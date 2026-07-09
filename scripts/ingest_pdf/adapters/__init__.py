"""Publisher-specific adapters. Add one per textbook layout."""
from .kononov import KononovAdapter

ADAPTERS = {
    "kononov": KononovAdapter,
}

__all__ = ["ADAPTERS", "KononovAdapter"]
