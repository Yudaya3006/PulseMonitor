from pydantic import BaseModel, HttpUrl, field_validator
from datetime import datetime
from typing import Optional, List

class UrlBase(BaseModel):
    url: str

    @field_validator("url")
    @classmethod
    def validate_url(cls, v: str) -> str:
        # Basic validation to ensure it's a valid URL format starting with http:// or https://
        v = v.strip()
        if not (v.startswith("http://") or v.startswith("https://")):
            raise ValueError("URL must start with http:// or https://")
        return v

class UrlCreate(UrlBase):
    pass

class Url(UrlBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True

class HealthCheck(BaseModel):
    id: int
    url_id: int
    status_code: Optional[int] = None
    response_time_ms: int
    is_up: bool
    checked_at: datetime

    class Config:
        from_attributes = True

class UrlStatus(BaseModel):
    id: int
    url: str
    created_at: datetime
    # The latest health check info, if any
    last_checked_at: Optional[datetime] = None
    last_status_code: Optional[int] = None
    last_response_time_ms: Optional[int] = None
    is_up: Optional[bool] = None

    class Config:
        from_attributes = True
