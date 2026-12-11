"""Crystal Casino V26 edition policy (standalone; NOT wired into server.app).

Fail-closed: load_policy() raises unless CRYSTAL_EDITION is social or web-demo. Purchases,
withdrawals and real money are always False here. Importing this package has no side effects.
Wiring it into Flask startup is a separate decision (it would require CRYSTAL_EDITION on Render).
"""
from .policy import Policy, load_policy, require_wallet

__all__ = ["Policy", "load_policy", "require_wallet"]
