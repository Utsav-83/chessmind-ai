import uuid
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Response
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import audit_log
from app.core.config import get_settings
from app.core.exceptions import ChessMindException, ErrorCodes
from app.models.user import User
from app.repositories.user import UserRepository
from app.schemas.auth import AuthInput

settings = get_settings()
ph = PasswordHasher()


class AuthService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.user_repo = UserRepository(db)

    def hash_password(self, password: str) -> str:
        """Hash password using argon2id."""
        return ph.hash(password)

    def verify_password(self, password: str, password_hash: str) -> bool:
        """Verify password against argon2id hash."""
        try:
            ph.verify(password_hash, password)
            return True
        except VerifyMismatchError:
            return False

    def create_access_token(self, user_id: str) -> str:
        """Create JWT access token."""
        expire = datetime.now(UTC) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
        to_encode = {"sub": user_id, "exp": expire, "iat": datetime.now(UTC)}
        return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)  # type: ignore[return-value]

    def decode_token(self, token: str) -> str | None:
        """Decode JWT token and return user_id."""
        try:
            payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
            return payload.get("sub")
        except JWTError:
            return None  # type: ignore[return-value]

    async def register(self, auth_input: AuthInput) -> tuple[User, str]:
        """Register a new user."""
        # Check if email already exists
        existing = await self.user_repo.get_by_email(auth_input.email)
        if existing:
            raise ChessMindException(ErrorCodes.INVALID_EMAIL, "Email already registered", 409)

        # Hash password
        password_hash = self.hash_password(auth_input.password)

        # Create user
        user = User(
            email=auth_input.email,
            password_hash=password_hash,
            display_name=auth_input.display_name,
        )
        try:
            user = await self.user_repo.create(user)
        except IntegrityError as cause:
            # TOCTOU: concurrent register can pass get_by_email then hit
            # ix_users_email. Map the race to the same 409 contract as the
            # pre-check instead of leaking a 500.
            raise ChessMindException(
                ErrorCodes.INVALID_EMAIL, "Email already registered", 409
            ) from cause

        # Audit log
        await audit_log(
            self.db,
            user_id=user.id,
            event_type="register",
            entity_type="user",
            entity_id=user.id,
            metadata={"email": auth_input.email},
        )

        # Create token
        token = self.create_access_token(str(user.id))
        return user, token

    async def login(self, auth_input: AuthInput) -> tuple[User, str]:
        """Authenticate user and return token."""
        user = await self.user_repo.get_by_email(auth_input.email)
        if not user or not self.verify_password(auth_input.password, user.password_hash):
            # Audit failed login
            await audit_log(
                self.db,
                user_id=user.id if user else None,
                event_type="failed_login",
                entity_type="user",
                entity_id=user.id if user else uuid.uuid4(),
                metadata={"email": auth_input.email, "reason": "invalid_credentials"},
            )
            raise ChessMindException(
                ErrorCodes.INVALID_CREDENTIALS, "Invalid email or password", 401
            )

        # Audit successful login
        await audit_log(
            self.db,
            user_id=user.id,
            event_type="login",
            entity_type="user",
            entity_id=user.id,
            metadata={"email": auth_input.email},
        )

        token = self.create_access_token(str(user.id))
        return user, token

    async def logout(self, user_id: str) -> None:
        """Logout user (audit log only, cookie cleared by client)."""
        await audit_log(
            self.db,
            user_id=uuid.UUID(user_id),
            event_type="logout",
            entity_type="user",
            entity_id=uuid.UUID(user_id),
            metadata={},
        )

    async def get_current_user(self, user_id: str) -> User | None:
        """Get current user by ID."""
        return await self.user_repo.get_by_id_unscoped(user_id)

    async def delete_user(self, user_id: str) -> bool:
        """Delete user and all their data."""
        user = await self.user_repo.get_by_id_unscoped(user_id)
        if not user:
            return False

        uid = uuid.UUID(user_id)
        # Audit before deletion
        await audit_log(
            self.db,
            user_id=uid,
            event_type="delete",
            entity_type="user",
            entity_id=uid,
            metadata={"email": user.email},
        )

        # Delete user (cascade will handle related data)
        await self.db.delete(user)
        await self.db.flush()
        return True

    async def export_user_data(self, user_id: str) -> dict | None:
        """Export all user data."""
        from app.models.analysis_job import AnalysisJob
        from app.models.game import Game
        from app.models.puzzle_attempt import PuzzleAttempt

        user = await self.user_repo.get_by_id_unscoped(user_id)
        if not user:
            return None

        # Get games
        games_result = await self.db.execute(
            select(Game).where(Game.user_id == user_id)
        )
        games = games_result.scalars().all()

        # Get analyses
        analyses_result = await self.db.execute(
            select(AnalysisJob).where(AnalysisJob.user_id == user_id)
        )
        analyses = analyses_result.scalars().all()

        # Get puzzle attempts
        attempts_result = await self.db.execute(
            select(PuzzleAttempt).where(PuzzleAttempt.user_id == user_id)
        )
        attempts = attempts_result.scalars().all()

        return {
            "user": {
                "id": str(user.id),
                "email": user.email,
                "display_name": user.display_name,
                "created_at": user.created_at.isoformat(),
            },
            "games": [
                {
                    "id": str(g.id),
                    "source_type": g.source_type,
                    "source_name": g.source_name,
                    "players": g.players,
                    "event": g.event,
                    "played_at": g.played_at.isoformat() if g.played_at else None,
                    "round": g.round,
                    "result": g.result,
                    "user_color": g.user_color,
                    "pgn_text": g.pgn_text,
                    "created_at": g.created_at.isoformat(),
                }
                for g in games
            ],
            "analyses": [
                {
                    "id": str(a.id),
                    "game_id": str(a.game_id),
                    "status": a.status,
                    "job_type": a.job_type,
                    "settings_json": a.settings_json,
                    "engine_name": a.engine_name,
                    "engine_version": a.engine_version,
                    "depth": a.depth,
                    "created_at": a.created_at.isoformat(),
                }
                for a in analyses
            ],
            "puzzle_attempts": [
                {
                    "id": str(pa.id),
                    "puzzle_id": str(pa.puzzle_id),
                    "submitted_moves": pa.submitted_moves,
                    "is_correct": pa.is_correct,
                    "hints_used": pa.hints_used,
                    "duration_ms": pa.duration_ms,
                    "status": pa.status,
                    "attempted_at": pa.attempted_at.isoformat() if pa.attempted_at else None,
                }
                for pa in attempts
            ],
        }

    def set_auth_cookie(self, response: Response, token: str) -> None:
        """Set JWT in httpOnly cookie."""
        response.set_cookie(
            key=settings.COOKIE_NAME,
            value=token,
            httponly=True,
            secure=settings.COOKIE_SECURE,
            samesite=settings.COOKIE_SAMESITE,  # type: ignore[arg-type]
            domain=settings.COOKIE_DOMAIN,
            max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
            path="/",
        )

    def clear_auth_cookie(self, response: Response) -> None:
        """Clear auth cookie."""
        response.delete_cookie(
            key=settings.COOKIE_NAME,
            httponly=True,
            secure=settings.COOKIE_SECURE,
            samesite=settings.COOKIE_SAMESITE,  # type: ignore[arg-type]
            domain=settings.COOKIE_DOMAIN,
            path="/",
        )


