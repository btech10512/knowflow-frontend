# Backend: access + refresh tokens (FastAPI)

I haven't seen your backend code, so this assumes FastAPI + SQLAlchemy + PyJWT (the OpenAPI looks like FastAPI).
Adapt names (`User`, `get_db`, `settings`) to your project.

## Contract (what the frontend expects)

| Endpoint | Request | Response |
|---|---|---|
| `POST /auth/login` | `{email, password}` | `{access_token, refresh_token, token_type:"bearer"}` |
| `POST /auth/refresh` | `{refresh_token}` | `{access_token, refresh_token, token_type:"bearer"}` |
| `POST /auth/logout` (optional) | `{refresh_token}` | `204` |

- Access token: short-lived (15 min). Sent as `Authorization: Bearer`.
- Refresh token: long-lived (30 days), **rotated on every use**. Old one is revoked.
- Invalid / expired / revoked refresh token -> **401** (the frontend then logs the user out).
- Reuse of an already-rotated refresh token -> revoke the whole token family (theft signal) and return 401.

## 1. Settings

```python
# config.py
ACCESS_TOKEN_TTL_MIN = 15
REFRESH_TOKEN_TTL_DAYS = 30
JWT_SECRET = "..."      # from env, >= 32 random bytes
JWT_ALG = "HS256"
```

## 2. DB model (refresh tokens are stored so they can be revoked)

```python
# models.py
import uuid
from datetime import datetime
from sqlalchemy import Column, DateTime, ForeignKey, String, Boolean
from sqlalchemy.dialects.postgresql import UUID

class RefreshToken(Base):
    __tablename__ = "refresh_tokens"
    jti        = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    family_id  = Column(UUID(as_uuid=True), nullable=False, index=True)  # one login = one family
    user_id    = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at = Column(DateTime, nullable=False)
    revoked    = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
```

Alembic: add the table (`alembic revision --autogenerate -m "refresh tokens"`).

## 3. Token helpers

```python
# security_tokens.py
import uuid
from datetime import datetime, timedelta, timezone
import jwt
from config import *

def _now(): return datetime.now(timezone.utc)

def create_access_token(user_id: uuid.UUID) -> str:
    return jwt.encode(
        {"sub": str(user_id), "type": "access", "iat": _now(),
         "exp": _now() + timedelta(minutes=ACCESS_TOKEN_TTL_MIN)},
        JWT_SECRET, algorithm=JWT_ALG)

def create_refresh_token(db, user_id, family_id=None) -> str:
    jti, family_id = uuid.uuid4(), family_id or uuid.uuid4()
    exp = _now() + timedelta(days=REFRESH_TOKEN_TTL_DAYS)
    db.add(RefreshToken(jti=jti, family_id=family_id, user_id=user_id, expires_at=exp.replace(tzinfo=None)))
    db.commit()
    return jwt.encode(
        {"sub": str(user_id), "type": "refresh", "jti": str(jti), "fam": str(family_id),
         "iat": _now(), "exp": exp},
        JWT_SECRET, algorithm=JWT_ALG)

def decode(token: str, expected_type: str) -> dict:
    payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])  # verifies exp
    if payload.get("type") != expected_type:
        raise jwt.InvalidTokenError("wrong token type")
    return payload
```

**Important:** your existing `get_current_user` dependency must decode with `expected_type="access"`,
so a refresh token can't be used as a bearer token.

## 4. Schemas

```python
class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"

class RefreshRequest(BaseModel):
    refresh_token: str
```

## 5. Routes

```python
# routers/auth.py
import jwt
from fastapi import APIRouter, Depends, HTTPException, Response, status

router = APIRouter(prefix="/auth", tags=["Authentication"])

@router.post("/login", response_model=TokenResponse)
def login(body: UserLogin, db=Depends(get_db)):
    user = authenticate(db, body.email, body.password)   # your existing logic
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    return TokenResponse(
        access_token=create_access_token(user.id),
        refresh_token=create_refresh_token(db, user.id),
    )

@router.post("/refresh", response_model=TokenResponse)
def refresh(body: RefreshRequest, db=Depends(get_db)):
    unauthorized = HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid refresh token")
    try:
        p = decode(body.refresh_token, "refresh")
    except jwt.PyJWTError:
        raise unauthorized

    row = db.get(RefreshToken, uuid.UUID(p["jti"]))
    if not row:
        raise unauthorized
    if row.revoked:
        # Reuse of a rotated token => likely stolen. Kill the whole family.
        db.query(RefreshToken).filter_by(family_id=row.family_id).update({"revoked": True})
        db.commit()
        raise unauthorized

    user = db.get(User, row.user_id)
    if not user or not user.is_active:
        raise unauthorized

    row.revoked = True                                   # rotate
    db.commit()
    return TokenResponse(
        access_token=create_access_token(user.id),
        refresh_token=create_refresh_token(db, user.id, family_id=row.family_id),
    )

@router.post("/logout", status_code=204)
def logout(body: RefreshRequest, db=Depends(get_db)):
    try:
        p = decode(body.refresh_token, "refresh")
        db.query(RefreshToken).filter_by(family_id=uuid.UUID(p["fam"])).update({"revoked": True})
        db.commit()
    except jwt.PyJWTError:
        pass
    return Response(status_code=204)
```

## 6. Housekeeping

- Periodically delete expired rows: `DELETE FROM refresh_tokens WHERE expires_at < now() - interval '7 days'`.
- Install: `pip install pyjwt`.
- CORS: allow your frontend origin and the `Authorization` header (not needed in dev, the Vite proxy handles it).
- Concurrency: the frontend sends only one refresh at a time per tab. Two open tabs can race, and the loser would trip
  reuse-detection. If that bites, add a ~10 s grace window: treat a just-rotated token (revoked < 10 s ago) as
  non-theft and return 401 without revoking the family (the tab then picks up the new token from localStorage on retry).

## 7. Quick test

```bash
curl -s -X POST $API/auth/login -H 'content-type: application/json' -d '{"email":"a@b.com","password":"..."}'
curl -s -X POST $API/auth/refresh -H 'content-type: application/json' -d '{"refresh_token":"<from above>"}'
# second call with the same refresh token must return 401 (rotated)
```
