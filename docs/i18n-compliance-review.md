# i18n compliance review: Crystal Casino (en / es / pt-BR / de)

Branch: `feature/i18n`. Generated from the catalogs in `i18n/*.json` by `/workspace/i18n-work/mkdoc.py`; the JSON files stay the source of truth.

> **The Spanish, Portuguese (Brazil) and German text was written by an AI translator, not a native-speaking compliance reviewer. A professional native review (ideally one with gambling / consumer-law experience in the target markets) is recommended before any of this ships to a store listing or to players.** Nothing here has been shown to Google Play, an age-rating body or a lawyer.

## What must hold in every language

1. The exact meaning of the disclaimer: *"Practice or success at social casino gaming does not imply future success at real money gambling."*
2. Coins have **no cash or real-world value** and **cannot be redeemed, traded or cashed out**.
3. **18+** appears on the age gate, the shop and the legal pages; the age gate blocks under-18 users.
4. Purchases are described as optional virtual-coin purchases; on Android they are Google Play Billing only (the web build is Stripe TEST MODE and says so).
5. Responsible-play wording stays calm and non-promotional; no "win real money" or "cash out" implication.

Automated guards (`server/test_i18n.py`, `tools/test_i18n.js`, `tools/check_release.py`): the English disclaimer / no-value / responsible texts equal `server/legal.py`; every locale translates them; the shop block contains both sentences; 18 stays in the age/shop/responsible text; placeholders and HTML tags survive; no catalog is missing a key. These checks cannot judge whether the wording is natural or legally adequate.

## Points a reviewer should look at first

- **Disclaimer (legal.simulated):** the three translations follow the English closely, but pt-BR says *não garante* ("does not guarantee"), a slightly different shade from "does not imply"; ask the reviewer which phrasing is customary for approved disclaimers in each market. Check that "does not imply" reads as a warning, not as a guarantee, and that "real money gambling" is the usual term (es *apuestas con dinero real*, pt-BR *jogos de azar com dinheiro real*, de *Glücksspiel um echtes Geld*).
- **"Social casino" term:** kept as *casino social* / *cassino social* / *Social Casino* (not translated into a gambling term).
- **Age gate:** Some target regions use 21+. The age is a single placeholder (`{age}`) in the long legal pages but a literal 18 in the short gate strings, so a regional age change needs both.
- **Helpline:** the responsible-play page names the Australian Gambling Help Online (1800 858 858) in all four languages. That is correct for Australia only. Spanish, Brazilian and German players need their own local support organisations; I did not invent numbers. A native/local reviewer should supply verified ones.
- **"Cash out" in Mines:** the English UI says "Cash out" / "Cashed out" for taking the current multiplier. In the translations this is rendered as *collect* (es *Cobrar*, pt-BR *Receber*, de *Einsammeln*) to avoid implying real money. **The English source still says "Cash out"**; recommend renaming it in English too (open question).
- **Prizes:** one English string said "cash prizes" next to "no cash value". I changed it to "coin prizes" in English as well (see commit message).
- **Payments:** "Buy with Stripe" is test-mode only on the web; the Android build must route through Google Play Billing, so these strings are never shown in the Play build.
- **Dealer / banca / crupier:** casino-table words are common loanwords; pt-BR uses *crupiê*, es *crupier*, de *Dealer*.

## 1. Age gate

### Age gate strings

**age.title**

- **en:** Are you 18 or older?
- **es:** ¿Tienes 18 años o más?
- **pt-BR:** Você tem 18 anos ou mais?
- **de:** Bist du 18 Jahre oder älter?

**age.intro**

- **en:** Crystal Casino is a social casino for entertainment. You must be 18 or older to play.
- **es:** Crystal Casino es un casino social de entretenimiento. Debes tener 18 años o más para jugar.
- **pt-BR:** O Crystal Casino é um cassino social de entretenimento. Você precisa ter 18 anos ou mais para jogar.
- **de:** Crystal Casino ist ein Social Casino zur Unterhaltung. Du musst mindestens 18 Jahre alt sein, um zu spielen.

**age.coins**

- **en:** Coins are for entertainment only, have no monetary value and cannot be redeemed for cash or prizes. Coins have no real-world value and cannot be redeemed.
- **es:** Las monedas son solo para entretenimiento, no tienen valor monetario y no se pueden canjear por dinero en efectivo ni premios. Las monedas no tienen valor en el mundo real y no se pueden canjear.
- **pt-BR:** As moedas são apenas para entretenimento, não têm valor monetário e não podem ser trocadas por dinheiro ou prêmios. As moedas não têm valor no mundo real e não podem ser resgatadas.
- **de:** Münzen dienen nur der Unterhaltung, haben keinen Geldwert und können nicht gegen Bargeld oder Preise eingelöst werden. Münzen haben keinen Wert in der realen Welt und können nicht eingelöst werden.

**age.hint**

- **en:** Play for fun. This is not real-money gambling. If you need a break, step away.
- **es:** Juega por diversión. Esto no es un juego de azar con dinero real. Si necesitas un descanso, aléjate un momento.
- **pt-BR:** Jogue por diversão. Isto não é jogo de azar com dinheiro real. Se precisar de uma pausa, afaste-se um pouco.
- **de:** Spiele zum Spaß. Dies ist kein Glücksspiel um echtes Geld. Wenn du eine Pause brauchst, mach eine.

**age.legal_links**

- **en:** By continuing you also agree to our <a href="/terms">Terms of Use</a> and <a href="/privacy">Privacy Policy</a>.
- **es:** Al continuar, también aceptas nuestras <a href="/terms">Condiciones de uso</a> y nuestra <a href="/privacy">Política de privacidad</a>.
- **pt-BR:** Ao continuar, você também concorda com nossos <a href="/terms">Termos de Uso</a> e nossa <a href="/privacy">Política de Privacidade</a>.
- **de:** Wenn du fortfährst, stimmst du außerdem unseren <a href="/terms">Nutzungsbedingungen</a> und unserer <a href="/privacy">Datenschutzerklärung</a> zu.

**age.yes**

- **en:** I am 18 or older
- **es:** Tengo 18 años o más
- **pt-BR:** Tenho 18 anos ou mais
- **de:** Ich bin 18 oder älter

**age.leave**

- **en:** Leave
- **es:** Salir
- **pt-BR:** Sair
- **de:** Verlassen

**age.blocked_title**

- **en:** 18+ only
- **es:** Solo para mayores de 18 años
- **pt-BR:** Somente para maiores de 18 anos
- **de:** Nur ab 18 Jahren

**age.blocked_body**

- **en:** You must be 18 or older to play Crystal Casino.
- **es:** Debes tener 18 años o más para jugar a Crystal Casino.
- **pt-BR:** Você precisa ter 18 anos ou mais para jogar o Crystal Casino.
- **de:** Du musst mindestens 18 Jahre alt sein, um Crystal Casino zu spielen.


## 2. Core compliance sentences

### Disclaimer, no-value, responsible-play, shop block

**legal.simulated**

- **en:** Practice or success at social casino gaming does not imply future success at real money gambling.
- **es:** La práctica o el éxito en los juegos de casino social no implica un éxito futuro en el juego con dinero real.
- **pt-BR:** A prática ou o sucesso em jogos de cassino social não garante sucesso futuro em jogos de azar com dinheiro real.
- **de:** Übung oder Erfolg bei Social-Casino-Spielen bedeutet nicht, dass du in Zukunft auch bei Glücksspielen um echtes Geld erfolgreich sein wirst.

**legal.coins_no_value**

- **en:** Coins are for entertainment only, have no monetary value and cannot be redeemed for cash or prizes.
- **es:** Las monedas son solo para entretenimiento, no tienen valor monetario y no se pueden canjear por dinero en efectivo ni premios.
- **pt-BR:** As moedas são apenas para entretenimento, não têm valor monetário e não podem ser trocadas por dinheiro ou prêmios.
- **de:** Münzen dienen nur der Unterhaltung, haben keinen Geldwert und können nicht gegen Bargeld oder Preise eingelöst werden.

**legal.responsible**

- **en:** Play for fun. This is a social casino, not real-money gambling. If you need a break, step away. 18+ only.
- **es:** Juega por diversión. Este es un casino social, no un juego de azar con dinero real. Si necesitas un descanso, aléjate un momento. Solo para mayores de 18 años.
- **pt-BR:** Jogue por diversão. Este é um cassino social, não um jogo de azar com dinheiro real. Se precisar de uma pausa, afaste-se um pouco. Somente para maiores de 18 anos.
- **de:** Spiele zum Spaß. Dies ist ein Social Casino, kein Glücksspiel um echtes Geld. Wenn du eine Pause brauchst, mach eine. Nur ab 18 Jahren.

**shop.legal**

- **en:** Coins are for entertainment only, have no monetary value and cannot be redeemed for cash or prizes. Coins have no real-world value and cannot be redeemed. Practice or success at social casino gaming does not imply future success at real money gambling. Crystal Casino is a social casino for entertainment. 18+ only. You must be 18 or older to play.
- **es:** Las monedas son solo para entretenimiento, no tienen valor monetario y no se pueden canjear por dinero en efectivo ni premios. Las monedas no tienen valor en el mundo real y no se pueden canjear. La práctica o el éxito en los juegos de casino social no implica un éxito futuro en el juego con dinero real. Crystal Casino es un casino social de entretenimiento. Solo para mayores de 18 años. Debes tener 18 años o más para jugar.
- **pt-BR:** As moedas são apenas para entretenimento, não têm valor monetário e não podem ser trocadas por dinheiro ou prêmios. As moedas não têm valor no mundo real e não podem ser resgatadas. A prática ou o sucesso em jogos de cassino social não garante sucesso futuro em jogos de azar com dinheiro real. O Crystal Casino é um cassino social de entretenimento. Somente para maiores de 18 anos. Você precisa ter 18 anos ou mais para jogar.
- **de:** Münzen dienen nur der Unterhaltung, haben keinen Geldwert und können nicht gegen Bargeld oder Preise eingelöst werden. Münzen haben keinen Wert in der realen Welt und können nicht eingelöst werden. Übung oder Erfolg bei Social-Casino-Spielen bedeutet nicht, dass du in Zukunft auch bei Glücksspielen um echtes Geld erfolgreich sein wirst. Crystal Casino ist ein Social Casino zur Unterhaltung. Nur ab 18 Jahren. Du musst mindestens 18 Jahre alt sein, um zu spielen.

**footer.legal**

- **en:** Coins are for entertainment only, have no monetary value and cannot be redeemed for cash or prizes. Coins have no real-world value and cannot be redeemed. 18+ only.
- **es:** Las monedas son solo para entretenimiento, no tienen valor monetario y no se pueden canjear por dinero en efectivo ni premios. Las monedas no tienen valor en el mundo real y no se pueden canjear. Solo para mayores de 18 años.
- **pt-BR:** As moedas são apenas para entretenimento, não têm valor monetário e não podem ser trocadas por dinheiro ou prêmios. As moedas não têm valor no mundo real e não podem ser resgatadas. Somente para maiores de 18 anos.
- **de:** Münzen dienen nur der Unterhaltung, haben keinen Geldwert und können nicht gegen Bargeld oder Preise eingelöst werden. Münzen haben keinen Wert in der realen Welt und können nicht eingelöst werden. Nur ab 18 Jahren.

**notice.coins_no_cash**

- **en:** Coins have no cash value and cannot be redeemed.
- **es:** Las monedas no tienen valor en efectivo y no se pueden canjear.
- **pt-BR:** As moedas não têm valor em dinheiro e não podem ser resgatadas.
- **de:** Münzen haben keinen Geldwert und können nicht eingelöst werden.

**privacy.copy**

- **en:** If you sign in, we store your Google name, email and avatar, plus your game progress (coins, XP and VIP tier, trophies, themes, missions, bonus timers and coin-pack purchases). Coins have no cash value and cannot be cashed out. You can delete your account at any time; this permanently removes your account and progress. Read the full <a href="/privacy">Privacy Policy</a> and <a href="/terms">Terms of Use</a>.
- **es:** Si inicias sesión, guardamos tu nombre, correo electrónico y avatar de Google, además de tu progreso en el juego (monedas, XP y nivel VIP, trofeos, temas, misiones, temporizadores de bonus y compras de paquetes de monedas). Las monedas no tienen valor en efectivo y no se pueden retirar. Puedes eliminar tu cuenta en cualquier momento; esto borra de forma permanente tu cuenta y tu progreso. Lee la <a href="/privacy">Política de privacidad</a> y las <a href="/terms">Condiciones de uso</a> completas.
- **pt-BR:** Se você entrar, armazenamos seu nome, e-mail e avatar do Google, além do seu progresso no jogo (moedas, XP e nível VIP, troféus, temas, missões, temporizadores de bônus e compras de pacotes de moedas). As moedas não têm valor em dinheiro e não podem ser sacadas. Você pode excluir sua conta a qualquer momento; isso remove permanentemente sua conta e seu progresso. Leia a <a href="/privacy">Política de Privacidade</a> e os <a href="/terms">Termos de Uso</a> completos.
- **de:** Wenn du dich anmeldest, speichern wir deinen Google-Namen, deine E-Mail-Adresse und dein Avatar sowie deinen Spielfortschritt (Münzen, XP und VIP-Stufe, Trophäen, Themen, Missionen, Bonus-Timer und Käufe von Münzpaketen). Münzen haben keinen Geldwert und können nicht ausgezahlt werden. Du kannst dein Konto jederzeit löschen; dadurch werden dein Konto und dein Fortschritt dauerhaft entfernt. Lies die vollständige <a href="/privacy">Datenschutzerklärung</a> und die <a href="/terms">Nutzungsbedingungen</a>.


## 3. Shop, purchase and "no cash value" wording

### Shop / purchase / cash-out wording

**ui.virtual_coins_no_cash_value**

- **en:** Virtual coins — no cash value
- **es:** Monedas virtuales: sin valor en efectivo
- **pt-BR:** Moedas virtuais: sem valor em dinheiro
- **de:** Virtuelle Münzen – ohne Geldwert

**ui.virtual_coins_no_cash_value_2**

- **en:** Virtual coins · no cash value
- **es:** Monedas virtuales · sin valor en efectivo
- **pt-BR:** Moedas virtuais · sem valor em dinheiro
- **de:** Virtuelle Münzen · ohne Geldwert

**ui.coins_are_for_entertainment_only_have**

- **en:** Coins are for entertainment only, have no monetary value and cannot be redeemed for cash or prizes. Play for fun. This is a social casino, not real-money gambling. If you need a break, step away. All outcomes are decided on the server.
- **es:** Las monedas son solo para entretenimiento, no tienen valor monetario y no se pueden canjear por dinero en efectivo ni premios. Juega por diversión. Este es un casino social, no un juego de azar con dinero real. Si necesitas un descanso, aléjate un momento. Todos los resultados se deciden en el servidor.
- **pt-BR:** As moedas são apenas para entretenimento, não têm valor monetário e não podem ser trocadas por dinheiro ou prêmios. Jogue por diversão. Este é um cassino social, não um jogo de azar com dinheiro real. Se precisar de uma pausa, afaste-se um pouco. Todos os resultados são decididos no servidor.
- **de:** Münzen dienen nur der Unterhaltung, haben keinen Geldwert und können nicht gegen Bargeld oder Preise eingelöst werden. Spiele zum Spaß. Dies ist ein Social Casino, kein Glücksspiel um echtes Geld. Wenn du eine Pause brauchst, mach eine. Alle Ergebnisse werden auf dem Server ermittelt.

**ui.use_google_to_save_your_coins**

- **en:** Use Google to save your coins, VIP, trophies and bonuses across devices. Coins have no cash value.
- **es:** Usa Google para guardar tus monedas, VIP, trofeos y bonus en todos tus dispositivos. Las monedas no tienen valor en efectivo.
- **pt-BR:** Use o Google para salvar suas moedas, VIP, troféus e bônus em todos os dispositivos. As moedas não têm valor em dinheiro.
- **de:** Nutze Google, um deine Münzen, VIP-Status, Trophäen und Boni auf allen Geräten zu speichern. Münzen haben keinen Geldwert.

**ui.this_permanently_deletes_your_account_and_2**

- **en:** This permanently deletes your account and game progress. Coins have no cash value. This cannot be undone.
- **es:** Esto elimina de forma permanente tu cuenta y tu progreso en el juego. Las monedas no tienen valor en efectivo. No se puede deshacer.
- **pt-BR:** Isso exclui permanentemente sua conta e seu progresso no jogo. As moedas não têm valor em dinheiro. Não é possível desfazer.
- **de:** Dadurch werden dein Konto und dein Spielfortschritt dauerhaft gelöscht. Münzen haben keinen Geldwert. Das kann nicht rückgängig gemacht werden.

**app.coins_are_for_entertainment_only_have**

- **en:** Coins are for entertainment only, have no monetary value and cannot be redeemed for cash or prizes.
- **es:** Las monedas son solo para entretenimiento, no tienen valor monetario y no se pueden canjear por dinero en efectivo ni premios.
- **pt-BR:** As moedas são apenas para entretenimento, não têm valor monetário e não podem ser trocadas por dinheiro ou prêmios.
- **de:** Münzen dienen nur der Unterhaltung, haben keinen Geldwert und können nicht gegen Bargeld oder Preise eingelöst werden.

**app.table_games_use_the_same_virtual**

- **en:** Table games use the same virtual coins. Place a listed stake, then deal or draw. Outcomes come from the server. Coins cannot be cashed out.
- **es:** Los juegos de mesa usan las mismas monedas virtuales. Haz una apuesta de las disponibles y reparte o roba. Los resultados vienen del servidor. Las monedas no se pueden retirar.
- **pt-BR:** Os jogos de mesa usam as mesmas moedas virtuais. Faça uma aposta disponível e distribua ou compre cartas. Os resultados vêm do servidor. As moedas não podem ser sacadas.
- **de:** Tischspiele verwenden dieselben virtuellen Münzen. Setze einen der angebotenen Einsätze und teile dann aus oder ziehe. Die Ergebnisse kommen vom Server. Münzen können nicht ausgezahlt werden.

**app.coins_have_no_cash_value**

- **en:** Coins have no cash value
- **es:** Las monedas no tienen valor en efectivo
- **pt-BR:** As moedas não têm valor em dinheiro
- **de:** Münzen haben keinen Geldwert

**app.stripe_checkout_in_test_mode_use**

- **en:** Stripe Checkout in TEST MODE. Use test card 4242 4242 4242 4242 (any future expiry, any CVC). Coins have no cash value.
- **es:** Stripe Checkout en MODO DE PRUEBA. Usa la tarjeta de prueba 4242 4242 4242 4242 (cualquier fecha de caducidad futura y cualquier CVC). Las monedas no tienen valor en efectivo.
- **pt-BR:** Stripe Checkout em MODO DE TESTE. Use o cartão de teste 4242 4242 4242 4242 (qualquer validade futura e qualquer CVC). As moedas não têm valor em dinheiro.
- **de:** Stripe Checkout im TESTMODUS. Nutze die Testkarte 4242 4242 4242 4242 (beliebiges zukünftiges Ablaufdatum, beliebiger CVC). Münzen haben keinen Geldwert.

**casino.cash_out_anytime_4_house_edge**

- **en:** Cash out anytime · ~4% house edge
- **es:** Cobra cuando quieras · ventaja de la casa de ~4 %
- **pt-BR:** Receba quando quiser · vantagem da casa de ~4%
- **de:** Jederzeit einsammeln · ca. 4 % Hausvorteil

**casino.cashed_out**

- **en:** Cashed out 
- **es:** Cobrado 
- **pt-BR:** Recebido 
- **de:** Eingesammelt 

**casino.pick_safe_crystals_then_cash_out**

- **en:** Pick safe crystals, then cash out. Hitting a mine loses the bet.
- **es:** Elige cristales seguros y luego cobra. Si pisas una mina, pierdes la apuesta.
- **pt-BR:** Escolha cristais seguros e depois receba. Acertar uma mina perde a aposta.
- **de:** Wähle sichere Kristalle und sammle dann ein. Wer auf eine Mine trifft, verliert den Einsatz.

**casino.cash_out**

- **en:** Cash out
- **es:** Cobrar
- **pt-BR:** Receber
- **de:** Einsammeln

**casino.coins_have_no_cash_value_and**

- **en:** Coins have no cash value and cannot be cashed out.
- **es:** Las monedas no tienen valor en efectivo y no se pueden retirar.
- **pt-BR:** As moedas não têm valor em dinheiro e não podem ser sacadas.
- **de:** Münzen haben keinen Geldwert und können nicht ausgezahlt werden.


## 4. Server-supplied legal lines (translated client-side by exact match)

These arrive from the API in English and are swapped for the catalog text; if no match is found the English is shown.

### Server legal lines

**Event rewards are virtual coins issued by the house for entertainment only. They have no cash value, cannot be redeemed, and cannot be transferred between players. Event boosts never change game payouts or RTP.**

- **en:** Event rewards are virtual coins issued by the house for entertainment only. They have no cash value, cannot be redeemed, and cannot be transferred between players. Event boosts never change game payouts or RTP.
- **es:** Las recompensas de los eventos son monedas virtuales entregadas por la casa solo con fines de entretenimiento. No tienen valor en efectivo, no se pueden canjear y no se pueden transferir entre jugadores. Los potenciadores de los eventos nunca cambian los pagos de los juegos ni el RTP.
- **pt-BR:** As recompensas dos eventos são moedas virtuais concedidas pela casa apenas para entretenimento. Não têm valor em dinheiro, não podem ser resgatadas e não podem ser transferidas entre jogadores. Os impulsos dos eventos nunca alteram os pagamentos dos jogos nem o RTP.
- **de:** Event-Belohnungen sind virtuelle Münzen, die vom Haus ausschließlich zur Unterhaltung ausgegeben werden. Sie haben keinen Geldwert, können nicht eingelöst und nicht zwischen Spielern übertragen werden. Event-Boosts verändern nie die Auszahlungen der Spiele oder den RTP.

**Play for fun — coins have no cash value.**

- **en:** Play for fun — coins have no cash value.
- **es:** Juega por diversión: las monedas no tienen valor en efectivo.
- **pt-BR:** Jogue por diversão: as moedas não têm valor em dinheiro.
- **de:** Spiele zum Spaß – Münzen haben keinen Geldwert.

**Club gifts are free virtual coins issued by the house for entertainment only. Sending a gift costs you nothing and does not change your balance. Coins have no cash value and cannot be transferred, withdrawn or redeemed.**

- **en:** Club gifts are free virtual coins issued by the house for entertainment only. Sending a gift costs you nothing and does not change your balance. Coins have no cash value and cannot be transferred, withdrawn or redeemed.
- **es:** Los regalos del club son monedas virtuales gratis entregadas por la casa solo con fines de entretenimiento. Enviar un regalo no te cuesta nada y no cambia tu saldo. Las monedas no tienen valor en efectivo y no se pueden transferir, retirar ni canjear.
- **pt-BR:** Os presentes do clube são moedas virtuais grátis concedidas pela casa apenas para entretenimento. Enviar um presente não custa nada e não altera o seu saldo. As moedas não têm valor em dinheiro e não podem ser transferidas, sacadas nem resgatadas.
- **de:** Club-Geschenke sind kostenlose virtuelle Münzen, die vom Haus ausschließlich zur Unterhaltung ausgegeben werden. Ein Geschenk zu senden kostet dich nichts und ändert dein Guthaben nicht. Münzen haben keinen Geldwert und können nicht übertragen, ausgezahlt oder eingelöst werden.

**League rewards are virtual coins issued by the house for entertainment only. Coins have no cash value, cannot be redeemed, and cannot be transferred between players. League points come from playing, not from how much you bet or buy.**

- **en:** League rewards are virtual coins issued by the house for entertainment only. Coins have no cash value, cannot be redeemed, and cannot be transferred between players. League points come from playing, not from how much you bet or buy.
- **es:** Las recompensas de la liga son monedas virtuales entregadas por la casa solo con fines de entretenimiento. Las monedas no tienen valor en efectivo, no se pueden canjear y no se pueden transferir entre jugadores. Los puntos de liga se obtienen jugando, no según cuánto apuestes o compres.
- **pt-BR:** As recompensas da liga são moedas virtuais concedidas pela casa apenas para entretenimento. As moedas não têm valor em dinheiro, não podem ser resgatadas e não podem ser transferidas entre jogadores. Os pontos da liga vêm de jogar, não de quanto você aposta ou compra.
- **de:** Liga-Belohnungen sind virtuelle Münzen, die vom Haus ausschließlich zur Unterhaltung ausgegeben werden. Münzen haben keinen Geldwert, können nicht eingelöst und nicht zwischen Spielern übertragen werden. Liga-Punkte gibt es fürs Spielen, nicht dafür, wie viel du setzt oder kaufst.

**All in-game prizes are for entertainment only. Trophies, themes, badges and bonus coins have no cash or real-world value and cannot be redeemed for money or prizes.**

- **en:** All in-game prizes are for entertainment only. Trophies, themes, badges and bonus coins have no cash or real-world value and cannot be redeemed for money or prizes.
- **es:** Todos los premios del juego son solo para entretenimiento. Los trofeos, temas, insignias y monedas de bonus no tienen valor en efectivo ni en el mundo real y no se pueden canjear por dinero ni premios.
- **pt-BR:** Todos os prêmios do jogo são apenas para entretenimento. Troféus, temas, emblemas e moedas de bônus não têm valor em dinheiro nem no mundo real e não podem ser trocados por dinheiro ou prêmios.
- **de:** Alle Preise im Spiel dienen nur der Unterhaltung. Trophäen, Themen, Abzeichen und Bonusmünzen haben weder Bargeld- noch Realwert und können nicht gegen Geld oder Preise eingelöst werden.

**Season rewards are virtual coins and cosmetics issued by the house for entertainment only. They have no cash value, cannot be redeemed, and cannot be transferred between players.**

- **en:** Season rewards are virtual coins and cosmetics issued by the house for entertainment only. They have no cash value, cannot be redeemed, and cannot be transferred between players.
- **es:** Las recompensas de temporada son monedas virtuales y cosméticos entregados por la casa solo con fines de entretenimiento. No tienen valor en efectivo, no se pueden canjear y no se pueden transferir entre jugadores.
- **pt-BR:** As recompensas da temporada são moedas virtuais e itens cosméticos concedidos pela casa apenas para entretenimento. Não têm valor em dinheiro, não podem ser resgatadas e não podem ser transferidas entre jogadores.
- **de:** Saison-Belohnungen sind virtuelle Münzen und Kosmetik, die vom Haus ausschließlich zur Unterhaltung ausgegeben werden. Sie haben keinen Geldwert, können nicht eingelöst und nicht zwischen Spielern übertragen werden.

**Coins are for entertainment only, have no monetary value and cannot be redeemed for cash or prizes.**

- **en:** Coins are for entertainment only, have no monetary value and cannot be redeemed for cash or prizes.
- **es:** Las monedas son solo para entretenimiento, no tienen valor monetario y no se pueden canjear por dinero en efectivo ni premios.
- **pt-BR:** As moedas são apenas para entretenimento, não têm valor monetário e não podem ser trocadas por dinheiro ou prêmios.
- **de:** Münzen dienen nur der Unterhaltung, haben keinen Geldwert und können nicht gegen Bargeld oder Preise eingelöst werden.

**Club rewards are virtual coins issued by the house for entertainment only. Coins have no cash value, cannot be redeemed, and cannot be transferred between players.**

- **en:** Club rewards are virtual coins issued by the house for entertainment only. Coins have no cash value, cannot be redeemed, and cannot be transferred between players.
- **es:** Las recompensas del club son monedas virtuales entregadas por la casa solo con fines de entretenimiento. Las monedas no tienen valor en efectivo, no se pueden canjear y no se pueden transferir entre jugadores.
- **pt-BR:** As recompensas do clube são moedas virtuais concedidas pela casa apenas para entretenimento. As moedas não têm valor em dinheiro, não podem ser resgatadas e não podem ser transferidas entre jogadores.
- **de:** Club-Belohnungen sind virtuelle Münzen, die vom Haus ausschließlich zur Unterhaltung ausgegeben werden. Münzen haben keinen Geldwert, können nicht eingelöst und nicht zwischen Spielern übertragen werden.

**Keno pays are fixed multipliers of your stake. Coins have no cash value.**

- **en:** Keno pays are fixed multipliers of your stake. Coins have no cash value.
- **es:** Los pagos del keno son multiplicadores fijos de tu apuesta. Las monedas no tienen valor en efectivo.
- **pt-BR:** Os pagamentos do keno são multiplicadores fixos da sua aposta. As moedas não têm valor em dinheiro.
- **de:** Keno-Auszahlungen sind feste Vielfache deines Einsatzes. Münzen haben keinen Geldwert.


## 5. Responsible-play page (server-rendered, /responsible-play)

### Responsible play

**legal.responsible.01_responsible_play**

- **en:** <h1>Responsible Play</h1>
- **es:** <h1>Juego responsable</h1>
- **pt-BR:** <h1>Jogo Responsável</h1>
- **de:** <h1>Verantwortungsvolles Spielen</h1>

**legal.responsible.02_last_updated_5_december**

- **en:** <p class="legal-updated">Last updated: 5 December 2026. Applies to the Crystal Casino social casino (web and any future Android app).</p>
- **es:** <p class="legal-updated">Última actualización: 5 de diciembre de 2026. Se aplica al casino social Crystal Casino (web y cualquier futura app de Android).</p>
- **pt-BR:** <p class="legal-updated">Última atualização: 5 de dezembro de 2026. Aplica-se ao cassino social Crystal Casino (web e qualquer futuro app Android).</p>
- **de:** <p class="legal-updated">Zuletzt aktualisiert: 5. Dezember 2026. Gilt für das Social Casino Crystal Casino (Web und jede künftige Android-App).</p>

**legal.responsible.03_crystal_casino_is_a**

- **en:** <p>Crystal Casino is a <strong>social casino for entertainment only</strong>. {coins_no_value} {simulated} You must be {age} or older to play.</p>
- **es:** <p>Crystal Casino es un <strong>casino social solo de entretenimiento</strong>. {coins_no_value} {simulated} Debes tener {age} años o más para jugar.</p>
- **pt-BR:** <p>O Crystal Casino é um <strong>cassino social apenas para entretenimento</strong>. {coins_no_value} {simulated} Você precisa ter {age} anos ou mais para jogar.</p>
- **de:** <p>Crystal Casino ist ein <strong>Social Casino ausschließlich zur Unterhaltung</strong>. {coins_no_value} {simulated} Du musst mindestens {age} Jahre alt sein, um zu spielen.</p>

**legal.responsible.04_responsible_these_tools_are**

- **en:** <p>{responsible} These tools are here to help you stay in control. They are free, they are on every account and guest profile, and you can use them whenever you like.</p>
- **es:** <p>{responsible} Estas herramientas están para ayudarte a mantener el control. Son gratuitas, están en todas las cuentas y perfiles de invitado, y puedes usarlas cuando quieras.</p>
- **pt-BR:** <p>{responsible} Estas ferramentas estão aqui para ajudar você a manter o controle. São gratuitas, estão em todas as contas e perfis de convidado, e você pode usá-las quando quiser.</p>
- **de:** <p>{responsible} Diese Werkzeuge helfen dir, die Kontrolle zu behalten. Sie sind kostenlos, in jedem Konto und Gastprofil verfügbar, und du kannst sie jederzeit nutzen.</p>

**legal.responsible.05_session_reminders**

- **en:** <h2>Session reminders</h2>
- **es:** <h2>Recordatorios de sesión</h2>
- **pt-BR:** <h2>Lembretes de sessão</h2>
- **de:** <h2>Sitzungserinnerungen</h2>

**legal.responsible.06_a_reminder_is_an**

- **en:** <p>A reminder is an optional check-in. After you have been playing for a while, it shows how long your session has lasted and how many coins you are up or down in that session, then lets you keep playing or take a break. It never tries to sell you anything.</p>
- **es:** <p>Un recordatorio es un aviso opcional. Cuando llevas un rato jugando, muestra cuánto ha durado tu sesión y cuántas monedas llevas ganadas o perdidas en ella, y te deja seguir jugando o tomarte un descanso. Nunca intenta venderte nada.</p>
- **pt-BR:** <p>Um lembrete é um aviso opcional. Depois de algum tempo jogando, ele mostra quanto tempo sua sessão durou e quantas moedas você ganhou ou perdeu nela, e deixa você continuar jogando ou fazer uma pausa. Ele nunca tenta vender nada.</p>
- **de:** <p>Eine Erinnerung ist ein optionaler Hinweis. Nachdem du eine Weile gespielt hast, zeigt sie, wie lange deine Sitzung gedauert hat und wie viele Münzen du in dieser Sitzung im Plus oder Minus bist, und lässt dich weiterspielen oder eine Pause einlegen. Sie versucht nie, dir etwas zu verkaufen.</p>

**legal.responsible.08_choose_30_minutes_60**

- **en:**   <li>Choose <strong>30 minutes, 60 minutes, 2 hours or off</strong> in <strong>Settings &rarr; Responsible play</strong>. The default is 60 minutes.</li>
- **es:**   <li>Elige <strong>30 minutos, 60 minutos, 2 horas o desactivado</strong> en <strong>Ajustes &rarr; Juego responsable</strong>. El valor predeterminado es 60 minutos.</li>
- **pt-BR:**   <li>Escolha <strong>30 minutos, 60 minutos, 2 horas ou desativado</strong> em <strong>Configurações &rarr; Jogo responsável</strong>. O padrão é 60 minutos.</li>
- **de:**   <li>Wähle <strong>30 Minuten, 60 Minuten, 2 Stunden oder Aus</strong> unter <strong>Einstellungen &rarr; Verantwortungsvolles Spielen</strong>. Standard sind 60 Minuten.</li>

**legal.responsible.09_a_session_is_a**

- **en:**   <li>A session is a run of play with no gap of 30 minutes or more. The session result counts coins staked and coins won in your games. Free bonuses and coin purchases are not counted.</li>
- **es:**   <li>Una sesión es una serie de juego sin pausas de 30 minutos o más. El resultado de la sesión cuenta las monedas apostadas y las monedas ganadas en tus juegos. No se cuentan los bonus gratis ni las compras de monedas.</li>
- **pt-BR:**   <li>Uma sessão é uma sequência de jogo sem intervalo de 30 minutos ou mais. O resultado da sessão considera as moedas apostadas e as moedas ganhas nos seus jogos. Bônus grátis e compras de moedas não são contados.</li>
- **de:**   <li>Eine Sitzung ist eine Spielphase ohne Unterbrechung von 30 Minuten oder mehr. Das Sitzungsergebnis zählt die gesetzten und die gewonnenen Münzen in deinen Spielen. Kostenlose Boni und Münzkäufe werden nicht mitgezählt.</li>

**legal.responsible.10_your_choice_is_saved**

- **en:**   <li>Your choice is saved on our servers with your player profile.</li>
- **es:**   <li>Tu elección se guarda en nuestros servidores junto con tu perfil de jugador.</li>
- **pt-BR:**   <li>Sua escolha é salva em nossos servidores junto com o seu perfil de jogador.</li>
- **de:**   <li>Deine Auswahl wird zusammen mit deinem Spielerprofil auf unseren Servern gespeichert.</li>

**legal.responsible.12_take_a_break**

- **en:** <h2>Take a break</h2>
- **es:** <h2>Tomar un descanso</h2>
- **pt-BR:** <h2>Fazer uma pausa</h2>
- **de:** <h2>Pause einlegen</h2>

**legal.responsible.13_if_you_want_to**

- **en:** <p>If you want to step away, <strong>Settings &rarr; Responsible play &rarr; Take a break</strong> pauses the app for <strong>24 hours or 7 days</strong>.</p>
- **es:** <p>Si quieres alejarte un tiempo, <strong>Ajustes &rarr; Juego responsable &rarr; Tomar un descanso</strong> pausa la app durante <strong>24 horas o 7 días</strong>.</p>
- **pt-BR:** <p>Se você quiser se afastar, <strong>Configurações &rarr; Jogo responsável &rarr; Fazer uma pausa</strong> suspende o app por <strong>24 horas ou 7 dias</strong>.</p>
- **de:** <p>Wenn du dich eine Weile zurückziehen möchtest, pausiert <strong>Einstellungen &rarr; Verantwortungsvolles Spielen &rarr; Pause einlegen</strong> die App für <strong>24 Stunden oder 7 Tage</strong>.</p>

**legal.responsible.15_while_a_break_is**

- **en:**   <li>While a break is running you cannot play any game, buy coins or claim free bonuses (daily and hourly bonuses, missions, club, season and event rewards). Your coins and progress are kept.</li>
- **es:**   <li>Mientras dure un descanso no puedes jugar a ningún juego, comprar monedas ni reclamar bonus gratis (bonus diarios y por hora, misiones, recompensas de club, de temporada y de eventos). Tus monedas y tu progreso se conservan.</li>
- **pt-BR:**   <li>Enquanto uma pausa estiver ativa, você não pode jogar, comprar moedas nem resgatar bônus grátis (bônus diários e por hora, missões, recompensas de clube, de temporada e de eventos). Suas moedas e seu progresso são mantidos.</li>
- **de:**   <li>Während einer Pause kannst du kein Spiel spielen, keine Münzen kaufen und keine kostenlosen Boni abholen (tägliche und stündliche Boni, Missionen, Club-, Saison- und Event-Belohnungen). Deine Münzen und dein Fortschritt bleiben erhalten.</li>

**legal.responsible.16_you_confirm_the_break**

- **en:**   <li>You confirm the break before it starts. <strong>It cannot be cancelled early</strong>, by you or by us. Choosing a break while one is running can only make it longer.</li>
- **es:**   <li>Confirmas el descanso antes de que empiece. <strong>No se puede cancelar antes de tiempo</strong>, ni por ti ni por nosotros. Si eliges un descanso mientras hay otro en curso, solo puede alargarlo.</li>
- **pt-BR:**   <li>Você confirma a pausa antes de ela começar. <strong>Ela não pode ser cancelada antes do fim</strong>, nem por você nem por nós. Escolher uma pausa enquanto outra está ativa só pode prolongá-la.</li>
- **de:**   <li>Du bestätigst die Pause, bevor sie beginnt. <strong>Sie kann nicht vorzeitig beendet werden</strong>, weder von dir noch von uns. Wenn du eine Pause wählst, während eine läuft, kann sie nur verlängert werden.</li>

**legal.responsible.17_the_end_time_is**

- **en:**   <li>The end time is shown in your own local time.</li>
- **es:**   <li>La hora de finalización se muestra en tu propia hora local.</li>
- **pt-BR:**   <li>O horário de término é mostrado no seu horário local.</li>
- **de:**   <li>Die Endzeit wird in deiner eigenen Ortszeit angezeigt.</li>

**legal.responsible.18_a_break_follows_you**

- **en:**   <li>A break follows you if you sign in, sign out or merge a guest profile.</li>
- **es:**   <li>Un descanso te acompaña si inicias sesión, cierras sesión o combinas un perfil de invitado.</li>
- **pt-BR:**   <li>Uma pausa acompanha você se você fizer login, sair da conta ou mesclar um perfil de convidado.</li>
- **de:**   <li>Eine Pause bleibt bestehen, wenn du dich anmeldest, abmeldest oder ein Gastprofil zusammenführst.</li>

**legal.responsible.19_if_you_pay_for**

- **en:**   <li>If you pay for a coin pack just before a break starts and finish the payment afterwards, we still credit that completed payment once.</li>
- **es:**   <li>Si pagas un paquete de monedas justo antes de que empiece un descanso y completas el pago después, acreditamos igualmente ese pago completado una sola vez.</li>
- **pt-BR:**   <li>Se você pagar por um pacote de moedas logo antes de uma pausa começar e concluir o pagamento depois, ainda creditamos esse pagamento concluído uma única vez.</li>
- **de:**   <li>Wenn du kurz vor Beginn einer Pause ein Münzpaket bezahlst und die Zahlung erst danach abschließt, schreiben wir diese abgeschlossene Zahlung trotzdem einmal gut.</li>

**legal.responsible.21_other_things_you_can**

- **en:** <h2>Other things you can do</h2>
- **es:** <h2>Otras cosas que puedes hacer</h2>
- **pt-BR:** <h2>Outras coisas que você pode fazer</h2>
- **de:** <h2>Weitere Möglichkeiten</h2>

**legal.responsible.23_play_only_with_time**

- **en:**   <li>Play only with time you can spare. Take regular breaks away from the screen.</li>
- **es:**   <li>Juega solo con el tiempo que puedas dedicar. Haz descansos regulares lejos de la pantalla.</li>
- **pt-BR:**   <li>Jogue apenas com o tempo que você pode dispor. Faça pausas regulares longe da tela.</li>
- **de:**   <li>Spiele nur mit Zeit, die du entbehren kannst. Mach regelmäßig Pausen vom Bildschirm.</li>

**legal.responsible.24_buying_coins_is_optional**

- **en:**   <li>Buying coins is optional and never needed to play: free starting, daily and hourly coins are always offered.</li>
- **es:**   <li>Comprar monedas es opcional y nunca es necesario para jugar: siempre se ofrecen monedas gratis iniciales, diarias y por hora.</li>
- **pt-BR:**   <li>Comprar moedas é opcional e nunca é necessário para jogar: moedas gratuitas iniciais, diárias e por hora são sempre oferecidas.</li>
- **de:**   <li>Der Kauf von Münzen ist optional und zum Spielen nie nötig: Kostenlose Start-, Tages- und Stundenmünzen gibt es immer.</li>

**legal.responsible.25_you_can_delete_your**

- **en:**   <li>You can delete your account from the profile screen at any time.</li>
- **es:**   <li>Puedes eliminar tu cuenta desde la pantalla de perfil en cualquier momento.</li>
- **pt-BR:**   <li>Você pode excluir sua conta na tela de perfil a qualquer momento.</li>
- **de:**   <li>Du kannst dein Konto jederzeit im Profilbildschirm löschen.</li>

**legal.responsible.27_need_to_talk_to**

- **en:** <h2>Need to talk to someone?</h2>
- **es:** <h2>¿Necesitas hablar con alguien?</h2>
- **pt-BR:** <h2>Precisa conversar com alguém?</h2>
- **de:** <h2>Möchtest du mit jemandem sprechen?</h2>

**legal.responsible.28_crystal_casino_does_not**

- **en:** <p>Crystal Casino does not offer real-money gambling, but social casino games can feel similar to it. If gambling is a worry for you or someone you know, free and confidential support is available. In Australia, call <strong>Gambling Help Online on 1800 858 858</strong> (24/7) or visit <a href="https://www.gamblinghelponline.org.au" rel="noopener noreferrer" target="_blank">gamblinghelponline.org.au</a>.</p>
- **es:** <p>Crystal Casino no ofrece juegos de azar con dinero real, pero los juegos de casino social pueden resultar parecidos. Si el juego te preocupa a ti o a alguien que conoces, existe ayuda gratuita y confidencial. En Australia, llama a <strong>Gambling Help Online al 1800 858 858</strong> (24 horas, 7 días) o visita <a href="https://www.gamblinghelponline.org.au" rel="noopener noreferrer" target="_blank">gamblinghelponline.org.au</a>.</p>
- **pt-BR:** <p>O Crystal Casino não oferece jogos de azar com dinheiro real, mas os jogos de cassino social podem parecer semelhantes. Se o jogo preocupa você ou alguém que você conhece, há ajuda gratuita e confidencial. Na Austrália, ligue para o <strong>Gambling Help Online no 1800 858 858</strong> (24 horas, 7 dias) ou acesse <a href="https://www.gamblinghelponline.org.au" rel="noopener noreferrer" target="_blank">gamblinghelponline.org.au</a>.</p>
- **de:** <p>Crystal Casino bietet kein Glücksspiel um echtes Geld an, aber Social-Casino-Spiele können sich ähnlich anfühlen. Wenn Glücksspiel für dich oder jemanden, den du kennst, ein Problem ist, gibt es kostenlose und vertrauliche Hilfe. In Australien kannst du <strong>Gambling Help Online unter 1800 858 858</strong> (rund um die Uhr) anrufen oder <a href="https://www.gamblinghelponline.org.au" rel="noopener noreferrer" target="_blank">gamblinghelponline.org.au</a> besuchen.</p>

**legal.responsible.29_privacy_policy_middot_terms**

- **en:** <p><a href="/privacy">Privacy Policy</a> &middot; <a href="/terms">Terms of Use</a> &middot; <a href="/">Back to Crystal Casino</a></p>
- **es:** <p><a href="/privacy">Política de privacidad</a> &middot; <a href="/terms">Condiciones de uso</a> &middot; <a href="/">Volver a Crystal Casino</a></p>
- **pt-BR:** <p><a href="/privacy">Política de Privacidade</a> &middot; <a href="/terms">Termos de Uso</a> &middot; <a href="/">Voltar ao Crystal Casino</a></p>
- **de:** <p><a href="/privacy">Datenschutzerklärung</a> &middot; <a href="/terms">Nutzungsbedingungen</a> &middot; <a href="/">Zurück zu Crystal Casino</a></p>


## 6. Privacy policy and terms

The privacy policy and terms of use are also in the catalogs (`legal.privacy.*`, `legal.terms.*`, 65 blocks each language). They are translated for convenience; the English version is the legally binding text and each translated page says so. Have a lawyer confirm that approach for each market, and do not publish a translated privacy policy to the Play Console listing without review.

## 7. Play Console items affected

- Store listing translations (title, short and full description) are **not** part of this branch; they need the same review.
- Data safety / IARC questionnaire answers do not change per language.
- Localised listing must repeat: virtual coins only, no cash value, 18+, the disclaimer sentence.
