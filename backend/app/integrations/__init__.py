"""Platform integrations for Chess.com and Lichess."""

from app.integrations.chess_com import ChessComClient
from app.integrations.client import PlatformClient
from app.integrations.lichess import LichessClient

__all__ = ["PlatformClient", "ChessComClient", "LichessClient"]
