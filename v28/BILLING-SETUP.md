# V28.5.1 billing configuration
Package: com.crystalcasino.game
Use existing server/game.py catalogue; do not create replacement IDs.
| Product ID | Coins | Proposed AUD |
|---|---:|---:|
| coins_small | 50000 | 4.99 |
| coins_medium | 120000 | 9.99 |
| coins_large | 280000 | 19.99 |
| coins_xlarge | 800000 | 49.99 |

Set PLAY_PACKAGE_NAME=com.crystalcasino.game on the dedicated social backend. Configure Google Play service account credentials as Render secrets, never in Git. Native client must set obfuscatedAccountId from /api/play/products, verify purchases server-side, consume only after durable credit, and recover outstanding purchases. Use Play localized prices. Disable multi-quantity. Keep shop disabled until internal-track tests pass, including missing/wrong account, duplicate token, pending, canceled, consumed, refund and interrupted connection. Existing clients without account binding will be rejected. No cash redemption. Do not share wallet with any real-money edition. This change is not deployed or tested.
