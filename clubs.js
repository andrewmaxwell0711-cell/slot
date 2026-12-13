/* Crystal Casino clubs — coins-only team play. Preset chat only. */
(function () {
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function CC() { return window.CrystalCasino; }
  function money(n) { return CC() && CC().money ? CC().money(n) : String(n); }
  function num(n) {
    if (CC() && CC().moneyShort) return CC().moneyShort(n);
    return Math.round(Number(n) || 0).toLocaleString(window.CCI18N.tag());
  }
  function toast(msg, err) {
    if (CC() && CC().toast) CC().toast(msg, !!err);
  }
  function api(path, opts) {
    if (!CC() || !CC().api) return Promise.reject(new Error(t("app.casino_loading")));
    return CC().api(path, opts);
  }

  let state = { club: null, catalog: null, open: [], board: [] };
  let pickedEmblem = "ruby";
  let pickedVis = "open";

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function applySnap(res) {
    if (res && CC() && CC().applySnapshot && (res.coins != null || res.snapshot)) {
      CC().applySnapshot(res.snapshot || res);
    }
  }

  /* ---- Club gifts: free coins issued by the house, once a day per member ---- */
  function gifts() { return (state && state.gifts) || {}; }
  function giftKey() {
    try {
      if (window.crypto && window.crypto.randomUUID) return "g-" + window.crypto.randomUUID();
    } catch (e) { /* fall through */ }
    return "g-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }
  function daysLeft(iso) {
    const ms = new Date(iso).getTime() - Date.now();
    if (!isFinite(ms) || ms <= 0) return t("clubs.expires_today");
    const d = Math.ceil(ms / 86400000);
    return d <= 1 ? t("clubs.expires_today") : t("clubs.expires_in_days", { d: d });
  }
  function renderGiftInbox(inClub) {
    const g = gifts();
    if (g.available === false) return "";
    const inbox = g.inbox || [];
    if (!inbox.length && !inClub) return "";
    const items = inbox.map((it) =>
      `<li class="gift-item">` +
      `<span class="gift-icon" aria-hidden="true">&#127873;</span>` +
      `<div><strong>${t("clubs.free_coins", { amount: num(it.amount) })}</strong>` +
      `<div class="club-meta">${t("clubs.from", { from: esc(it.from), esc: esc(daysLeft(it.expires_at)) })}</div></div>` +
      `<button type="button" class="btn btn-gold js-gift-claim" data-id="${esc(it.id)}">${t("app.claim")}</button>` +
      `</li>`
    ).join("");
    return `
      <div class="clubs-card gifts-card" id="club-gift-inbox">
        <h3>${t("clubs.gift_inbox")}</h3>
        <ul class="gift-list">${items || `<li class="gift-empty hint">${t("clubs.no_gifts_waiting")}</li>`}</ul>
        ${inbox.length ? `<div class="clubs-actions"><button type="button" class="btn btn-gold" id="btn-gift-claim-all">${t("clubs.claim_all_coins", { pending_total: num(g.pending_total) })}</button></div>` : ""}
        <p class="club-meta">${t("clubs.gifts_are_free_coins_and_stay", { esc: esc(g.expiry_days || 7) })}</p>
      </div>`;
  }
  function renderGiftSend(club) {
    const g = gifts();
    if (g.available === false) return "";
    const others = (club.members || []).filter((m) => !m.is_me && m.ref);
    const sent = new Set(g.sent_today || []);
    const left = others.filter((m) => !sent.has(m.ref)).length;
    return `
      <div class="clubs-card gifts-card" id="club-gift-send">
        <h3>${t("clubs.club_gifts")}</h3>
        <p class="hint">${t("clubs.send_each_club_member_a_free", { amount: num(g.amount) })}</p>
        <div class="clubs-actions">
          <button type="button" class="btn btn-gold" id="btn-gift-all" ${left ? "" : "disabled"}>${left ? t("clubs.send_to_all", { left: left }) : t("clubs.sent_to_everyone_today")}</button>
        </div>
      </div>`;
  }
  function giftButton(m) {
    if (m.is_me || !m.ref) return "";
    const g = gifts();
    if (g.available === false) return "";
    const done = (g.sent_today || []).indexOf(m.ref) !== -1;
    return `<button type="button" class="btn btn-outline js-gift-send" data-ref="${esc(m.ref)}" ${done ? "disabled" : ""}>${done ? t("clubs.sent_today") : t("clubs.send_gift")}</button>`;
  }
  async function giftCall(path, body, btn, okMsg) {
    if (btn) btn.disabled = true;
    try {
      const res = await api(path, { method: "POST", body: JSON.stringify(Object.assign({ key: giftKey() }, body || {})) });
      applySnap(res);
      state = res;
      render();
      if (okMsg) toast(okMsg(res));
    } catch (e) {
      if (e && e.data && e.data.club !== undefined) { state = e.data; applySnap(e.data); render(); }
      else if (btn) btn.disabled = false;
      toast((e && e.message) || t("clubs.something_went_wrong"), true);
    }
  }
  function onGiftSend(btn) {
    return giftCall("/api/clubs/gifts/send", { ref: btn.getAttribute("data-ref") }, btn,
      () => t("clubs.gift_sent_it_costs_you_nothing"));
  }
  function onGiftAll(btn) {
    return giftCall("/api/clubs/gifts/send-all", {}, btn, (r) =>
      r.sent ? t("app.gifts_sent", { count: r.sent }) : t("clubs.no_new_gifts_to_send_today"));
  }
  function onGiftClaim(btn) {
    return giftCall("/api/clubs/gifts/claim", { gift_id: btn.getAttribute("data-id") }, btn, (r) =>
      r.awarded ? t("clubs.free_coins_added_virtual_coins_no", { awarded: num(r.awarded) }) : t("clubs.that_gift_was_already_claimed"));
  }
  function onGiftClaimAll(btn) {
    return giftCall("/api/clubs/gifts/claim-all", {}, btn, (r) =>
      r.awarded ? t("clubs.free_coins_added_virtual_coins_no", { awarded: num(r.awarded) }) : t("clubs.nothing_to_claim"));
  }


  /* ---- Weekly Club Leagues: standings are server-computed; play points only ---- */
  function league() { return (state && state.league) || {}; }
  function timeLeft(iso) {
    const ms = new Date(iso).getTime() - Date.now();
    if (!isFinite(ms) || ms <= 0) return t("clubs.ending_now");
    const mins = Math.floor(ms / 60000);
    const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
    if (d > 0) return t("clubs.time_left_dh", { d: d, h: h });
    if (h > 0) return t("clubs.time_left_hm", { h: h, m: m });
    return t("clubs.time_left_m", { m: Math.max(1, m) });
  }
  function ordinal(n) {
    if (window.CCI18N && window.CCI18N.locale() !== "en") return t("app.ordinal", { n: n });
    const v = n % 100, suf = ["th", "st", "nd", "rd"];
    return n + (suf[(v - 20) % 10] || suf[v] || suf[0]);
  }
  const ZONE_TEXT = { promote: t("clubs.promotion_zone"), demote: t("clubs.demotion_zone"), safe: "" };
  function leagueCrest(tier) {
    const id = (tier && tier.id) || "bronze";
    return `<span class="league-crest tier-${esc(id)}" aria-hidden="true"><i></i></span>`;
  }
  function renderLastWeek(lw) {
    if (!lw) return "";
    if (lw.ready === false) {
      return `<div class="league-last"><h4>${t("clubs.last_week")}</h4><p class="club-meta">${t("clubs.results_are_being_finalised_check_back")}</p></div>`;
    }
    const outcome = lw.result === "promoted" ? t("clubs.promoted_to", { next_tier_label: esc(lw.next_tier_label) })
      : lw.result === "demoted" ? t("clubs.moved_down_to", { next_tier_label: esc(lw.next_tier_label) }) : t("clubs.staying_in", { next_tier_label: esc(lw.next_tier_label) });
    let action = "";
    if (lw.claimed) {
      action = `<p class="league-claimed">${t("clubs.claimed_free_coins", { claimed_amount: num(lw.claimed_amount), p2: lw.badge ? t("clubs.badge") + esc(lw.badge) : "" })}</p>`;
    } else if (lw.claimable) {
      action = `<div class="clubs-actions"><button type="button" class="btn btn-gold" id="btn-league-claim">${t("clubs.claim_free_coins", { reward_coins: num(lw.reward_coins), p2: lw.badge ? t("clubs.plus_badge", { badge: esc(lw.badge) }) : "" })}</button></div>`;
    } else if (lw.min_note) {
      action = `<p class="club-meta">${esc(lw.min_note)}</p>`;
    }
    return `
      <div class="league-last">
        <h4>${t("clubs.last_week_s_result")}</h4>
        <p class="club-meta"><strong>${t("clubs.league", { tier_label: esc(lw.tier_label) })}</strong> ${t("clubs.of_club_pts", { rank: ordinal(lw.rank), league_size: lw.league_size, club_points: num(lw.club_points), outcome: outcome })}</p>
        ${action}
      </div>`;
  }
  function renderLeague(club) {
    const L = league();
    if (L.available === false || !L.in_club) return "";
    const cat = L.catalog || {};
    const pts = cat.points || {};
    const lastWeek = renderLastWeek(L.last_week);
    const legal = esc(cat.legal || t("clubs.league_rewards_are_virtual_coins_with"));
    const rules = `
      <details class="league-rules">
        <summary>${t("clubs.how_league_points_work")}</summary>
        <ul>
          <li>${t("clubs.points_for_each_round_you_play", { round: num(pts.round), round_cap: num(pts.round_cap) })}</li>
          <li>${t("clubs.points_for_each_season_mission_you", { mission: num(pts.mission), mission_cap: num(pts.mission_cap) })}</li>
          <li>${t("clubs.points_for_each_different_day_you", { active_day: num(pts.active_day) })}</li>
          <li>${t("clubs.buying_coins_never_earns_points_and")}</li>
        </ul>
      </details>`;
    if (!L.placed) {
      const nt = (L.next_tier && L.next_tier.label) || "Bronze";
      return `
        <div class="clubs-card league-card" id="club-league" role="region" aria-labelledby="league-h">
          <div class="league-head">
            ${leagueCrest(L.next_tier)}
            <div><h3 id="league-h">${t("clubs.weekly_league")}</h3>
            <p class="club-meta">${t("clubs.league_2", { nt: esc(nt) })} <time datetime="${esc(L.week_ends_at)}">${esc(timeLeft(L.week_ends_at))}</time></p></div>
          </div>
          <p>${t("clubs.play_a_round_this_week_to", { nt: esc(nt) })}</p>
          ${lastWeek}${rules}
          <p class="club-legal">${legal}</p>
        </div>`;
    }
    const lg = L.league;
    const standings = (lg.standings || []).map((r) => {
      const z = [r.is_me ? t("clubs.your_club") : "", ZONE_TEXT[r.zone] || ""].filter(Boolean).join(" · ");
      return `<li class="league-row zone-${esc(r.zone)}${r.is_me ? " is-me" : ""}"${r.is_me ? ' aria-current="true"' : ""}>` +
        `<span class="league-rank">${r.rank}</span>` +
        `<img src="${esc(r.emblem_src)}" alt="" width="32" height="32">` +
        `<span class="league-name"><strong>${esc(r.name)}</strong>${z ? `<span class="league-zone">${esc(z)}</span>` : ""}</span>` +
        `<strong class="league-pts">${num(r.points)}<small> ${t("clubs.pts")}</small></strong></li>`;
    }).join("");
    const me = L.me || {};
    const rewards = (L.rewards || []).map((r) => `<li><span>${esc(r.label)}</span><strong>${num(r.coins)}</strong></li>`).join("");
    const zoneNote = [];
    if (lg.promote_places) zoneNote.push(t("clubs.top_move_up", { promote_places: lg.promote_places }));
    if (lg.demote_places) zoneNote.push(t("clubs.bottom_move_down", { demote_places: lg.demote_places }));
    return `
      <div class="clubs-card league-card" id="club-league" role="region" aria-labelledby="league-h">
        <div class="league-head">
          ${leagueCrest(L.tier)}
          <div><h3 id="league-h">${t("clubs.weekly_league")}</h3>
          <p class="club-meta">${t("clubs.league_club", { label: esc(L.tier.label), number: lg.number, size: lg.size, count: lg.size })}</p></div>
          <div class="league-time"><strong><time datetime="${esc(L.week_ends_at)}">${esc(timeLeft(L.week_ends_at))}</time></strong><span>${t("clubs.resets_mon_00_00_perth")}</span></div>
        </div>
        <p class="league-summary">${t("clubs.your_club_is")} <strong>${ordinal(lg.my_rank || 1)}</strong> ${t("clubs.of_with", { size: lg.size })} <strong>${t("clubs.pts_2", { my_club_points: num(lg.my_club_points) })}</strong>.${zoneNote.length ? " " + esc(zoneNote.join(", ")) + t("clubs.at_week_end") : ""}</p>
        <ol class="league-standings" id="league-standings" tabindex="0" aria-label="${t("clubs.league_standings_clubs", { size: lg.size })}">${standings}</ol>
        <p class="league-you">${t("clubs.you")} <strong>${t("clubs.pts_3", { points: num(me.points) })}</strong> ${t("clubs.rounds_active_day", { rounds: num(me.rounds), active_days: num(me.active_days), count: me.active_days })}</p>
        <div class="league-rewards"><h4>${t("clubs.week_end_rewards")} <span class="club-meta">${t("clubs.free_coins_league", { label: esc(L.tier.label) })}</span></h4><ul>${rewards}</ul></div>
        <div id="league-status" class="sr-only" role="status" aria-live="polite"></div>
        ${lastWeek}${rules}
        <p class="club-legal">${legal}</p>
      </div>`;
  }
  async function onLeagueClaim(btn) {
    if (btn) btn.disabled = true;
    const live = $("#league-status");
    try {
      const res = await api("/api/clubs/league/claim", { method: "POST", body: "{}" });
      applySnap(res);
      state = res;
      render();
      const msg = res && res.awarded
        ? t("clubs.free_coins_added_virtual_coins_no", { awarded: num(res.awarded) })
        : t("clubs.already_claimed_last_week_s_league");
      toast(msg);
      const l2 = $("#league-status"); if (l2) l2.textContent = msg;
    } catch (e) {
      if (e && e.data && e.data.club !== undefined) { state = e.data; applySnap(e.data); render(); }
      else if (btn) btn.disabled = false;
      const msg = (e && e.message) || t("clubs.could_not_claim_the_league_reward");
      toast(msg, true);
      const l2 = $("#league-status"); if (l2) l2.textContent = msg;
    }
  }

  async function load() {
    const data = await api("/api/clubs");
    state = data || state;
    if (data && data.catalog && data.catalog.emblems && !pickedEmblem) {
      pickedEmblem = data.catalog.emblems[0].id;
    }
    render();
    return data;
  }

  function progressPct(prog) {
    if (!prog) return 0;
    const cap = (prog.tiers && prog.tiers.length) ? prog.tiers[prog.tiers.length - 1].points : 1;
    return Math.max(0, Math.min(100, Math.round((Number(prog.points) || 0) / cap * 100)));
  }

  function renderBrowse() {
    const cat = state.catalog || {};
    const emblems = cat.emblems || [];
    const open = state.open || [];
    const board = (state.board && state.board.clubs) || [];
    const emblemBtns = emblems.map((e) =>
      `<button type="button" class="club-emblem-pick${e.id === pickedEmblem ? " is-on" : ""}" data-emblem="${esc(e.id)}" aria-label="${esc(e.label)}">` +
      `<img src="${esc(e.src)}" alt="" width="44" height="44"></button>`
    ).join("");
    const openItems = open.length
      ? open.map((c) =>
          `<li>` +
          `<img src="${esc(c.emblem_src)}" alt="">` +
          `<div><strong>${esc(c.name)}</strong><div class="club-meta">${t("clubs.pts_this_week", { member_count: c.member_count, cap: c.cap, points: num(c.points) })}</div></div>` +
          `<button type="button" class="btn btn-gold js-join-open" data-id="${esc(c.id)}" ${c.full ? "disabled" : ""}>${c.full ? t("clubs.full") : t("clubs.join")}</button>` +
          `</li>`
        ).join("")
      : `<li><div>${t("clubs.no_open_clubs_yet_create_one")}</div></li>`;
    const boardItems = board.length
      ? board.map((c) =>
          `<li>` +
          `<img src="${esc(c.emblem_src)}" alt="">` +
          `<div><strong>#${c.rank} ${esc(c.name)}</strong><div class="club-meta">${t("app.n_members", { count: c.member_count })}</div></div>` +
          `<strong>${num(c.points)} pts</strong>` +
          `</li>`
        ).join("")
      : `<li><div>${t("clubs.no_club_scores_yet_this_week")}</div></li>`;
    return `
      <div class="clubs-card" id="club-create-card">
        <h3>${t("clubs.create_a_club")}</h3>
        <p class="hint">${t("clubs.pick_a_name_and_emblem_clubs")}</p>
        <label for="club-name">${t("clubs.club_name")}</label>
        <input id="club-name" type="text" maxlength="24" minlength="3" autocomplete="off" placeholder="${t("clubs.crystal_guild")}">
        <label>${t("clubs.emblem")}</label>
        <div class="emblem-row" id="club-emblems">${emblemBtns}</div>
        <label>${t("clubs.visibility")}</label>
        <div class="club-vis-row">
          <button type="button" class="btn btn-outline js-vis ${pickedVis === "open" ? "is-on" : ""}" data-vis="open">${t("clubs.open")}</button>
          <button type="button" class="btn btn-outline js-vis ${pickedVis === "invite" ? "is-on" : ""}" data-vis="invite">${t("clubs.invite_only")}</button>
        </div>
        <div class="clubs-actions">
          <button type="button" class="btn btn-gold" id="btn-club-create">${t("clubs.create_club")}</button>
        </div>
      </div>
      <div class="clubs-card">
        <h3>${t("clubs.join_with_an_invite_code")}</h3>
        <label for="club-invite">${t("clubs.invite_code")}</label>
        <input id="club-invite" type="text" maxlength="12" autocomplete="off" placeholder="${t("clubs.abc123")}" spellcheck="false">
        <div class="clubs-actions">
          <button type="button" class="btn btn-gold" id="btn-club-join-code">${t("clubs.join_club")}</button>
        </div>
      </div>
      <div class="clubs-card">
        <h3>${t("clubs.open_clubs")}</h3>
        <ul class="club-open-list">${openItems}</ul>
      </div>
      <div class="clubs-card">
        <h3>${t("clubs.weekly_club_leaderboard")}</h3>
        <p class="hint">${t("clubs.resets_monday_00_00_australia_perth", { esc: esc(cat.week_id || "") })}</p>
        <ul class="club-board">${boardItems}</ul>
      </div>
    `;
  }

  function renderMine() {
    const club = state.club;
    const cat = state.catalog || {};
    const prog = club.progress || {};
    const pct = progressPct(prog);
    const tiers = (prog.tiers || []).map((t) =>
      `<div class="club-tier${prog.tier >= t.tier ? " is-reached" : ""}">` +
      `<strong>${esc(t.label)}</strong>${num(t.points)} pts` +
      `<div>${num(t.coins)} coins</div></div>`
    ).join("");
    const members = (club.members || []).map((m, i) =>
      `<li>` +
      `<img src="${esc(club.emblem_src)}" alt="">` +
      `<div><strong>${i + 1}. ${esc(m.nickname)}</strong><div class="club-meta">${t("clubs.plays", { role: esc(m.role), spins: m.spins })}</div></div>` +
      `<div class="club-member-side"><strong>${t("clubs.pts_3", { points: num(m.points) })}</strong>${giftButton(m)}</div>` +
      `</li>`
    ).join("");
    const phrases = (cat.phrases || []).map((p) =>
      `<button type="button" class="club-phrase" data-phrase="${esc(p.id)}">${esc(p.text)}</button>`
    ).join("");
    const chat = (club.chat || []).map((c) =>
      `<li><strong>${esc(c.nickname)}</strong> ${esc(c.text)}</li>`
    ).join("") || `<li class="hint">${t("clubs.no_messages_yet_use_a_preset")}</li>`;
    const board = (state.board && state.board.clubs) || [];
    const boardItems = board.map((c) =>
      `<li>` +
      `<img src="${esc(c.emblem_src)}" alt="">` +
      `<div><strong>#${c.rank} ${esc(c.name)}</strong><div class="club-meta">${t("app.n_members", { count: c.member_count })}</div></div>` +
      `<strong>${num(c.points)} pts</strong>` +
      `</li>`
    ).join("") || `<li><div>${t("clubs.no_club_scores_yet_this_week")}</div></li>`;
    const claimLabel = club.claimed
      ? t("clubs.claimed_coins", { claimed_amount: num(club.claimed_amount) })
      : (club.can_claim ? t("clubs.claim_coins", { reward_coins: num(prog.reward_coins) }) : t("clubs.reward_locked"));
    return `
      <div class="clubs-card">
        <div class="club-identity">
          <img class="club-emblem" src="${esc(club.emblem_src)}" alt="" width="64" height="64">
          <div>
            <h3>${esc(club.name)}</h3>
            <p class="club-meta">${t("clubs.members", { member_count: club.member_count, cap: club.cap, p5: club.visibility === "invite" ? t("clubs.invite_only") : t("clubs.open") })}</p>
          </div>
        </div>
        <div class="club-progress">
          <p class="club-meta">${t("clubs.weekly_goal_pts", { esc: esc(prog.week_id || ""), points: num(prog.points) })}</p>
          <div class="club-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
            <span class="club-progress-fill" style="width:${pct}%"></span>
          </div>
          <div class="club-tiers">${tiers}</div>
        </div>
        <div class="clubs-actions">
          <button type="button" class="btn btn-gold" id="btn-club-claim" ${club.can_claim ? "" : "disabled"}>${claimLabel}</button>
          <button type="button" class="btn btn-outline" id="btn-club-leave">${t("clubs.leave_club")}</button>
        </div>
        <p class="club-meta">${t("clubs.invite_code_2")} <span class="invite-code">${esc(club.invite_code)}</span></p>
      </div>
      ${renderLeague(club)}
      ${renderGiftInbox(true)}
      ${renderGiftSend(club)}
      <div id="club-swaps-slot"></div>
      <div class="clubs-card">
        <h3>${t("clubs.this_week_s_contributions")}</h3>
        <ul class="club-members">${members}</ul>
      </div>
      <div class="clubs-card">
        <h3>${t("clubs.quick_chat")}</h3>
        <p class="hint">${t("clubs.preset_phrases_only_no_free_text")}</p>
        <ul class="club-chat-log">${chat}</ul>
        <div class="phrase-row">${phrases}</div>
      </div>
      <div class="clubs-card">
        <h3>${t("clubs.weekly_club_leaderboard")}</h3>
        <ul class="club-board">${boardItems}</ul>
      </div>
    `;
  }

  function render() {
    const root = $("#clubs-body");
    if (!root) return;
    const legal = (state.catalog && state.catalog.legal)
      || t("clubs.club_rewards_are_virtual_coins_issued");
    if (!state.available && state.catalog) {
      /* available may be missing on older payloads; treat as true when catalog exists */
    }
    if (state.available === false) {
      root.innerHTML = `<div class="clubs-card"><p class="hint">${t("clubs.clubs_are_not_available_on_this")}</p></div><p class="club-legal">${esc(legal)}</p>`;
      return;
    }
    root.innerHTML = (state.club ? renderMine() : renderGiftInbox(false) + renderBrowse()) + `<p class="club-legal">${esc(legal)}</p>`;
    bind();
    const swapSlot = $("#club-swaps-slot");
    if (swapSlot && window.CrystalAlbums && window.CrystalAlbums.renderSwaps) window.CrystalAlbums.renderSwaps(swapSlot);
  }

  function bind() {
    const root = $("#clubs-page");
    if (!root || root.dataset.bound === "1") {
      /* re-rendered HTML needs fresh listeners each time; always bind on new nodes */
    }
    $$("#club-emblems .club-emblem-pick").forEach((btn) => {
      btn.addEventListener("click", () => {
        pickedEmblem = btn.getAttribute("data-emblem") || "ruby";
        $$("#club-emblems .club-emblem-pick").forEach((b) => b.classList.toggle("is-on", b === btn));
      });
    });
    $$(".js-vis").forEach((btn) => {
      btn.addEventListener("click", () => {
        pickedVis = btn.getAttribute("data-vis") || "open";
        $$(".js-vis").forEach((b) => b.classList.toggle("is-on", b === btn));
      });
    });
    const createBtn = $("#btn-club-create");
    if (createBtn) createBtn.addEventListener("click", onCreate);
    const joinCode = $("#btn-club-join-code");
    if (joinCode) joinCode.addEventListener("click", onJoinCode);
    $$(".js-join-open").forEach((btn) => {
      btn.addEventListener("click", () => onJoin({ club_id: btn.getAttribute("data-id") }));
    });
    $$(".js-gift-send").forEach((btn) => btn.addEventListener("click", () => onGiftSend(btn)));
    $$(".js-gift-claim").forEach((btn) => btn.addEventListener("click", () => onGiftClaim(btn)));
    const giftAll = $("#btn-gift-all");
    if (giftAll) giftAll.addEventListener("click", () => onGiftAll(giftAll));
    const giftClaimAll = $("#btn-gift-claim-all");
    if (giftClaimAll) giftClaimAll.addEventListener("click", () => onGiftClaimAll(giftClaimAll));
    const board = $("#league-standings"), mine = board && board.querySelector(".is-me");
    if (board && mine) board.scrollTop = Math.max(0, mine.offsetTop - (board.clientHeight - mine.offsetHeight) / 2);
    const leagueClaim = $("#btn-league-claim");
    if (leagueClaim) leagueClaim.addEventListener("click", () => onLeagueClaim(leagueClaim));
    const claim = $("#btn-club-claim");
    if (claim) claim.addEventListener("click", onClaim);
    const leave = $("#btn-club-leave");
    if (leave) leave.addEventListener("click", onLeave);
    $$(".club-phrase").forEach((btn) => {
      btn.addEventListener("click", () => onChat(btn.getAttribute("data-phrase")));
    });
  }

  async function onCreate() {
    const name = ($("#club-name") && $("#club-name").value) || "";
    try {
      const res = await api("/api/clubs", {
        method: "POST",
        body: JSON.stringify({ name, emblem: pickedEmblem, visibility: pickedVis }),
      });
      if (res && res.error) { toast(res.error, true); return; }
      state = res;
      render();
      toast(t("clubs.club_created_coins_have_no_cash"));
    } catch (e) {
      toast((e && e.message) || t("clubs.could_not_create_the_club"), true);
    }
  }

  async function onJoinCode() {
    const code = ($("#club-invite") && $("#club-invite").value) || "";
    return onJoin({ invite_code: code });
  }

  async function onJoin(body) {
    try {
      const res = await api("/api/clubs/join", { method: "POST", body: JSON.stringify(body) });
      if (res && res.error) { toast(res.error, true); return; }
      state = res;
      render();
      toast(t("clubs.welcome_to_the_club"));
    } catch (e) {
      toast((e && e.message) || t("clubs.could_not_join_that_club"), true);
    }
  }

  async function onLeave() {
    if (!window.confirm(t("clubs.leave_this_club_you_can_rejoin"))) return;
    try {
      const res = await api("/api/clubs/leave", { method: "POST", body: "{}" });
      if (res && res.error) { toast(res.error, true); return; }
      state = res;
      render();
      toast(t("clubs.you_left_the_club"));
    } catch (e) {
      toast((e && e.message) || t("clubs.could_not_leave_the_club"), true);
    }
  }

  async function onClaim() {
    try {
      const res = await api("/api/clubs/claim", { method: "POST", body: "{}" });
      applySnap(res);
      if (res && res.error && !res.already_claimed) { toast(res.error, true); return; }
      if (res && res.already_claimed) {
        toast(t("clubs.already_claimed_this_week_s_club"));
      } else if (res && res.awarded) {
        toast(t("clubs.club_reward_coins_virtual_coins_no", { awarded: num(res.awarded) }));
      }
      state = res;
      render();
    } catch (e) {
      toast((e && e.message) || t("clubs.could_not_claim_the_reward"), true);
    }
  }

  async function onChat(phraseId) {
    try {
      const res = await api("/api/clubs/chat", { method: "POST", body: JSON.stringify({ phrase_id: phraseId }) });
      if (res && res.error) { toast(res.error, true); return; }
      state = res;
      render();
    } catch (e) {
      toast((e && e.message) || t("clubs.could_not_send_that_phrase"), true);
    }
  }

  window.CrystalClubs = { load, render };
})();
