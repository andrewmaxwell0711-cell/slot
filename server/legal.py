"""Privacy policy, terms, and the required simulated-gambling disclosure.

These strings are the source of truth for /privacy, /terms, the age gate,
the shop, the footer, and the Google Play store-copy checklist. Coins have
no cash value. Do not mention the internal house pool in public legal copy.
"""

from __future__ import annotations

# Exact sentence required for Google Play / simulated-gambling disclosure.
SIMULATED_GAMBLING = (
    "Practice or success at social casino gaming does not imply future success "
    "at real money gambling."
)

AGE_LIMIT = 18

COINS_NO_VALUE = (
    "Coins are for entertainment only, have no monetary value and cannot be "
    "redeemed for cash or prizes."
)

RESPONSIBLE_PLAY = (
    "Play for fun. This is a social casino, not real-money gambling. "
    "If you need a break, step away. 18+ only."
)

PRIVACY_URL = "/privacy"
TERMS_URL = "/terms"


def disclosure_block() -> str:
    """Shop, footer and store-listing paragraph."""
    return (
        f"{COINS_NO_VALUE} Coins have no real-world value and cannot be redeemed. "
        f"{SIMULATED_GAMBLING} "
        f"Crystal Casino is a social casino for entertainment. "
        f"18+ only. You must be {AGE_LIMIT} or older to play."
    )


def privacy_html() -> str:
    return f"""
<h1>Privacy Policy</h1>
<p class="legal-updated">Last updated: 7 December 2026. Applies to the Crystal Casino social casino (web and any future Android app).</p>
<p>Crystal Casino is a <strong>social casino for entertainment only</strong>. {COINS_NO_VALUE} {SIMULATED_GAMBLING} You must be {AGE_LIMIT} or older to play.</p>

<h2>Who we are</h2>
<p>This policy describes how the operator of Crystal Casino (“we”) collects and uses information when you play as a guest or sign in. We do not sell your personal information. Coins have no cash value. There is no cash-out, withdrawal or redemption of coins for money or prizes.</p>

<h2>Information we collect</h2>
<h3>Google account details (if you sign in)</h3>
<p>When you choose Google sign-in, we store the name, email address and profile photo (avatar) that Google provides after you consent, so we can identify your account and show your profile.</p>
<h3>Game progress</h3>
<p>For guests and signed-in players we store game progress needed to run the social casino: a player identifier, virtual coin balance, experience and VIP tier, trophies and cabinet themes, daily missions, bonus claim times, tutorial completion, your responsible-play settings (reminder interval and the end time of any break you start), and a history of settled rounds used for leaderboards and missions. Guests are identified by a cookie on your device.</p>
<h3>Purchase records</h3>
<p>If you buy a virtual coin pack on the web, we store a record of that purchase (the Stripe Checkout session identifier, the pack, the coin amount and the time) so we can credit coins once and handle support questions. On a future Android app, coin packs will be sold through Google Play Billing and we will store the Play purchase token and order identifiers for the same purpose. Purchase records are not a cash wallet and cannot be withdrawn.</p>
<h3>Technical and crash information</h3>
<p>We log technical events such as error messages, device or browser type, and the page or action that failed, so we can fix bugs. If crash reporting is enabled, a processor such as Sentry may receive this diagnostic information. We do not use this to serve advertising.</p>

<h2>How we use information</h2>
<ul>
  <li>To operate the game, keep your progress, and credit free bonuses or purchased coin packs.</li>
  <li>To sign you in, display your profile, and honour a request to delete your account.</li>
  <li>To keep the ledger accurate (for example, making sure a purchase or daily bonus is only granted once).</li>
  <li>To diagnose crashes and improve stability.</li>
  <li>To meet legal obligations and prevent abuse.</li>
</ul>
<p>We do not use your data to offer real-money gambling, and we do not cash out or transfer coins between players.</p>

<h3>Optional reminders (Android app only)</h3>
<p>In the Android app you can turn on “Free coin reminders” in Settings. It is off by default. If you turn it on, Android asks whether Crystal Casino may show notifications. The app then schedules at most one reminder a day on your device, only when your free daily coins or a club gift are waiting, and not during a break. These are local notifications created on your phone: we do not send push messages, we do not collect a push token or notification identifier, and turning reminders on does not give us any extra personal information. Your reminder choice is kept on your device. You can turn reminders off in Settings or in your phone's notification settings at any time.</p>

<h2>Cookies and sessions</h2>
<p>We use a guest cookie (<code>fr_player</code>) so your device can keep its progress, and — after you sign in — HttpOnly session and readable CSRF cookies (<code>cc_session</code>, <code>cc_csrf</code>) to keep you signed in securely.</p>

<h2>Sharing</h2>
<p>We share data with service providers only as needed to run the product:</p>
<ul>
  <li>Google, for sign-in (if you use it).</li>
  <li>Stripe, for web coin-pack checkout in test or live payments we may enable later on the web only. Stripe is not used inside the Android app.</li>
  <li>Google Play, for in-app coin packs on Android (planned; not used on the web).</li>
  <li>Our hosting provider, and an error-reporting provider if configured.</li>
</ul>
<p>We do not sell personal information or share it for cross-context advertising.</p>

<h2>Retention and account deletion</h2>
<p>We keep account and progress data while your account or guest profile is active. You can delete your signed-in account at any time from the in-app profile (“Delete my account”). Deletion permanently removes your Google profile fields and game progress from our player records. We may retain limited purchase or security logs for a short period where we must, for fraud prevention or legal compliance, and then delete or irreversibly anonymise them.</p>

<h2>International processing</h2>
<p>Our hosting and providers may process data outside your country, including Australia and the United States, with appropriate safeguards used by those providers.</p>

<h2>Your choices</h2>
<p>You can play as a guest without a Google account. You can skip the first-time tutorial, decline sign-in, and stop playing at any time. You can request deletion from the profile screen. For privacy questions, use the in-app profile or the contact path published with the official store listing when the Android app is submitted.</p>

<h2>Children</h2>
<p>Crystal Casino is for adults. You must be {AGE_LIMIT} or older. We do not knowingly collect personal information from children.</p>

<p><a href="/terms">Terms of Use</a> · <a href="/responsible-play">Responsible Play</a> · <a href="/">Back to Crystal Casino</a></p>
"""


def responsible_play_html() -> str:
    return f"""
<h1>Responsible Play</h1>
<p class="legal-updated">Last updated: 5 December 2026. Applies to the Crystal Casino social casino (web and any future Android app).</p>
<p>Crystal Casino is a <strong>social casino for entertainment only</strong>. {COINS_NO_VALUE} {SIMULATED_GAMBLING} You must be {AGE_LIMIT} or older to play.</p>
<p>{RESPONSIBLE_PLAY} These tools are here to help you stay in control. They are free, they are on every account and guest profile, and you can use them whenever you like.</p>

<h2>Session reminders</h2>
<p>A reminder is an optional check-in. After you have been playing for a while, it shows how long your session has lasted and how many coins you are up or down in that session, then lets you keep playing or take a break. It never tries to sell you anything.</p>
<ul>
  <li>Choose <strong>30 minutes, 60 minutes, 2 hours or off</strong> in <strong>Settings &rarr; Responsible play</strong>. The default is 60 minutes.</li>
  <li>A session is a run of play with no gap of 30 minutes or more. The session result counts coins staked and coins won in your games. Free bonuses and coin purchases are not counted.</li>
  <li>Your choice is saved on our servers with your player profile.</li>
</ul>

<h2>Take a break</h2>
<p>If you want to step away, <strong>Settings &rarr; Responsible play &rarr; Take a break</strong> pauses the app for <strong>24 hours or 7 days</strong>.</p>
<ul>
  <li>While a break is running you cannot play any game, buy coins or claim free bonuses (daily and hourly bonuses, missions, club, season and event rewards). Your coins and progress are kept.</li>
  <li>You confirm the break before it starts. <strong>It cannot be cancelled early</strong>, by you or by us. Choosing a break while one is running can only make it longer.</li>
  <li>The end time is shown in your own local time.</li>
  <li>A break follows you if you sign in, sign out or merge a guest profile.</li>
  <li>If you pay for a coin pack just before a break starts and finish the payment afterwards, we still credit that completed payment once.</li>
</ul>

<h2>Other things you can do</h2>
<ul>
  <li>Play only with time you can spare. Take regular breaks away from the screen.</li>
  <li>Buying coins is optional and never needed to play: free starting, daily and hourly coins are always offered.</li>
  <li>You can delete your account from the profile screen at any time.</li>
</ul>

<h2>Need to talk to someone?</h2>
<p>Crystal Casino does not offer real-money gambling, but social casino games can feel similar to it. If gambling is a worry for you or someone you know, free and confidential support is available. In Australia, call <strong>Gambling Help Online on 1800 858 858</strong> (24/7) or visit <a href="https://www.gamblinghelponline.org.au" rel="noopener noreferrer" target="_blank">gamblinghelponline.org.au</a>.</p>

<p><a href="/privacy">Privacy Policy</a> &middot; <a href="/terms">Terms of Use</a> &middot; <a href="/">Back to Crystal Casino</a></p>
"""


def terms_html() -> str:
    return f"""
<h1>Terms of Use</h1>
<p class="legal-updated">Last updated: 28 November 2026. Applies to the Crystal Casino social casino (web and any future Android app).</p>

<h2>Social casino only</h2>
<p>Crystal Casino is a social casino for entertainment. {COINS_NO_VALUE} {SIMULATED_GAMBLING}</p>
<p>There is no real-money gambling, no betting with cash, and no way to withdraw, cash out, transfer or redeem coins for money, goods or prizes of monetary value. Optional coin packs only add more virtual coins for play inside the app.</p>

<h2>Age requirement</h2>
<p>You must be {AGE_LIMIT} years of age or older. We show an age gate before play. If you are not {AGE_LIMIT} or older, you must leave and must not use the service.</p>

<h2>Accounts and guests</h2>
<p>You may play as a guest or sign in with Google. You are responsible for activity on your account. You may delete your signed-in account from the profile screen; this removes your account and stored progress as described in the <a href="/privacy">Privacy Policy</a>.</p>

<h2>Virtual coins and purchases</h2>
<p>Starting coins and free daily or hourly bonuses are provided so that purchasing is never required to play. Coin packs bought on the <strong>web</strong> are processed by Stripe. Coin packs sold <strong>inside an Android app distributed on Google Play</strong> must use Google Play Billing; Stripe will not be used for those in-app Android purchases. All purchases of coins are final virtual items for entertainment, subject to the store’s refund rules, and have no cash value.</p>

<h2>Responsible play</h2>
<p>You can set session reminders and take a break of 24 hours or 7 days from Settings. A break cannot be cancelled early and pauses games, coin purchases and free bonuses until it ends. See <a href="/responsible-play">Responsible Play</a>.</p>

<h2>Fair play and outcomes</h2>
<p>Game outcomes (spins, cards, draws and tables) are decided on our servers. You agree not to attack, cheat, interfere with, or misuse the service, and not to attempt to extract cash value from coins.</p>

<h2>Availability</h2>
<p>The service is provided as-is for entertainment, may change, and may be interrupted for maintenance or policy reasons. We may add, change or retire games, bonuses or features.</p>

<h2>Disclaimers</h2>
<p>{SIMULATED_GAMBLING} We do not warrant that you will win virtual coins or enjoy any particular result. To the extent allowed by law, we are not liable for lost virtual progress or entertainment value.</p>

<h2>Governing notes</h2>
<p>If a part of these terms is unenforceable, the rest still applies. The Privacy Policy is part of these terms. We may update these terms; the date above will change, and continued use after an update means you accept the revised terms.</p>

<p><a href="/privacy">Privacy Policy</a> · <a href="/responsible-play">Responsible Play</a> · <a href="/">Back to Crystal Casino</a></p>
"""
