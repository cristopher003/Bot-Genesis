"""WhatsApp Cloud API channel adapter (whatsapp-channel change).

Importing this package registers the `whatsapp` channel port — see
`channels.register_channel`'s docstring for the extension-point contract
this fulfils. `server.py` imports this module (for its side effect only) so
registration runs before `mount_channels()` is called from the app's
lifespan.

Public surface kept intentionally small: everything else here is an
implementation detail of the webhook route / outbound send / idempotency
store.
"""

from __future__ import annotations

from ..channels import register_channel
from .router import WEBHOOK_PATH, mount_whatsapp_routes

register_channel("whatsapp", mount_whatsapp_routes)

__all__ = ["WEBHOOK_PATH", "mount_whatsapp_routes"]
