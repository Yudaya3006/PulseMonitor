from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Boolean
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from .database import Base

class Url(Base):
    __tablename__ = "urls"

    id = Column(Integer, primary_key=True, index=True)
    url = Column(String, unique=True, index=True, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Relationship to health checks - cascades deletions
    checks = relationship("HealthCheck", back_populates="url", cascade="all, delete-orphan")


class HealthCheck(Base):
    __tablename__ = "health_checks"

    id = Column(Integer, primary_key=True, index=True)
    url_id = Column(Integer, ForeignKey("urls.id", ondelete="CASCADE"), nullable=False)
    status_code = Column(Integer, nullable=True) # Null if network/DNS failure
    response_time_ms = Column(Integer, nullable=False)
    is_up = Column(Boolean, nullable=False)
    checked_at = Column(DateTime(timezone=True), server_default=func.now(), index=True, nullable=False)

    # Back-reference relationship
    url = relationship("Url", back_populates="checks")
