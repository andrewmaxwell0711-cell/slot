"""Fail-closed edition configuration; no payment or wallet implementation."""
from dataclasses import dataclass
import os
@dataclass(frozen=True)
class Policy:
    edition: str
    currency: str
    wallet_namespace: str
    purchases_enabled: bool = False
    withdrawals_enabled: bool = False
    real_money_enabled: bool = False

def load_policy(environ=None):
    env = os.environ if environ is None else environ
    edition = env.get('CRYSTAL_EDITION')
    if edition not in ('social','web-demo'):
        raise RuntimeError('Explicit CRYSTAL_EDITION=social or web-demo required')
    return Policy(edition, 'virtual_coins' if edition == 'social' else 'demo_credits', 'social-v1' if edition == 'social' else 'demo-v1')

def require_wallet(policy, namespace):
    if namespace != policy.wallet_namespace:
        raise PermissionError('Cross-edition wallet access denied')
