const $ = (s) => document.querySelector(s),
  $$ = (s) => document.querySelectorAll(s);
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
let auth = JSON.parse(localStorage.auth || "null"),
  game = JSON.parse(localStorage.match || "null"),
  ws,
  seq = game?.seq || 0,
  online = false,
  signup = false,
  timer,
  chat = [],
  alerts = false;
const api = async (path, body) => {
  const r = await fetch(
    "/api/" + (path.startsWith("auth") ? path : "matches/demo/" + path),
    {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(auth ? { Authorization: "Bearer " + auth.token } : {}),
      },
      body: JSON.stringify(body),
    },
  );
  const data = await r.json();
  if (!r.ok) {
    if (r.status === 401 && auth) {
      auth = null;
      delete localStorage.auth;
      account();
    }
    throw Error(data.error);
  }
  return data;
};
function toast(msg) {
  clearTimeout(timer);
  $("#toast").hidden = false;
  $("#toast").textContent = msg;
  timer = setTimeout(() => ($("#toast").hidden = true), 3400);
}
const overs = (n) => Math.floor(n / 6) + "." + (n % 6);
const rate = (r, n) => (n ? ((6 * r) / n).toFixed(2) : "0.00");
const chip = (k) => '<span class="chip k' + k + '">' + k + "</span>";
function side(t, i) {
  const waiting = game.innings === 1 && i === 1;
  return `<div class="side"><div class="team"><span class="flag">${i ? "🇮🇳" : "🇦🇺"}</span>${t.team}${!game.done && game.innings === i + 1 ? '<span class="bat" title="Batting"></span>' : ""}</div>
 ${waiting ? '<div class="wait">Yet to bat</div>' : '<div class="total">' + t.runs + "/" + t.wickets + " <span>(" + overs(t.legal) + ")</span></div>"}</div>`;
}
function ballButton(b) {
  return `<button class="chip k${b.kind}" data-ball="${b.seq}" aria-label="Inspect ${b.over - 1}.${b.ball}, ${b.kind}">${b.kind}</button>`;
}
function render() {
  const focus = document.activeElement?.dataset.ball;
  const focusParent = document.activeElement?.closest("#strip, #balls");
  if (!game) return;
  const [aus, ind] = game.sides,
    t = game.sides[game.innings - 1],
    need = aus.runs + 1 - ind.runs,
    left = 120 - ind.legal;
  const line = game.done
    ? need <= 0
      ? "India won by " + (10 - ind.wickets) + " wickets"
      : need === 1
        ? "Match tied"
        : "Australia won by " + (need - 1) + " runs"
    : game.innings === 1
      ? "Australia elected to bat first"
      : "India need " + need + " runs from " + left + " balls";
  $("#score").innerHTML =
    side(ind, 1) +
    '<div class="vs">VS</div>' +
    side(aus, 0) +
    '<div class="line">' +
    line +
    "</div>";
  $("#strip").innerHTML =
    "<div>CRR <b>" +
    rate(t.runs, t.legal) +
    "</b></div>" +
    (game.innings === 2 && !game.done
      ? "<div>RRR <b>" + rate(need, left) + "</b></div>"
      : "") +
    '<div class="recent">' +
    (t.current?.length ? "This over" : "Last over") +
    " " +
    game.balls
      .slice(-(t.last?.length || 1))
      .map(ballButton)
      .join("") +
    "</div>";
  feed();
  if (focus && focusParent)
    focusParent
      .querySelector('[data-ball="' + focus + '"]')
      ?.focus({ preventScroll: true });
  if ($("#delivery").open) updateDetailNav();
  $("#card").innerHTML = game.sides
    .map(
      (t, i) =>
        `<h3>${t.team} · ${t.runs}/${t.wickets} (${overs(t.legal)})</h3><table><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>${t.bat.map((a, j) => `<tr><td>${a.name}${game.innings === i + 1 && !game.done && j === t.strike ? " *" : ""}${a.out ? " · out" : ""}</td><td>${a.b ? a.r : "–"}</td><td>${a.b}</td><td>${a.four}</td><td>${a.six}</td><td>${a.b ? ((100 * a.r) / a.b).toFixed(1) : "–"}</td></tr>`).join("")}</tbody></table>Extras · ${t.extras}`,
    )
    .reverse()
    .join("");
  options();
}
// Keep a historical over selected even as new overs arrive.
let selectedOver = null;
const overKey = (b) => [b.round, b.innings, b.over].join("/");
function feed() {
  if (!game?.balls.length) return;
  const pages = [...new Set(game.balls.map(overKey))];
  const last = pages.length - 1;
  if (!pages.includes(selectedOver)) selectedOver = null;
  const index = selectedOver === null ? last : pages.indexOf(selectedOver);
  const deliveries = game.balls.filter((b) => overKey(b) === pages[index]);
  const { innings, over } = deliveries[0];
  $("#over-label").textContent =
    (innings === 1 ? "AUS" : "IND") + " · Over " + over;
  $("#latest").hidden = index === last;
  $("#older").disabled = index === 0;
  $("#newer").disabled = index === last;
  function show(i) {
    selectedOver = i === last ? null : pages[i];
    feed();
  }
  $("#older").onclick = () => show(index - 1);
  $("#newer").onclick = () => show(index + 1);
  $("#latest").onclick = () => show(last);

  drawChart(pages, index, deliveries, show);
  const f = $("#filter").selectedIndex;
  $("#balls").innerHTML =
    deliveries
      .reverse()
      .filter((b) => !f || (f === 1 ? b.kind === 4 || b.kind === 6 : b.wicket))
      .map(
        (b) =>
          (b.highlights
            ? '<div class="summary">' + b.highlights.join("<br>") + "</div>"
            : b.end
              ? '<div class="end">End of over ' +
                b.over +
                " · " +
                b.overRuns +
                " runs <b>" +
                (b.innings === 1 ? "AUS" : "IND") +
                " " +
                b.score +
                "/" +
                b.wickets +
                "</b></div>"
              : "") +
          `<article><button class="inspect" data-ball="${b.seq}" aria-label="View ball ${b.over - 1}.${b.ball} details"></button><time>${b.over - 1}.${b.ball}</time>${chip(b.kind)}<div><b>${b.bowler.split(" ").at(-1)} to ${b.batter.split(" ").at(-1)}</b><p id="c${b.seq}">${esc(b.commentary)}</p></div></article>`,
      )
      .join("") || '<p class="empty">No matching deliveries yet.</p>';
}
$("#filter").onchange = feed;

function drawChart(pages, index, deliveries, show) {
  const active = deliveries.at(-1);
  const overs = new Map();
  for (const b of game.balls)
    if (b.innings === active.innings) overs.set(b.over, b);
  const jump = $("#jump");
  if (jump.dataset.tail !== pages.at(-1)) {
    jump.dataset.tail = pages.at(-1);
    jump.innerHTML = pages
      .map((key, i) => {
        const [, innings, no] = key.split("/");
        return `<option value="${i}">${innings === "1" ? "AUS" : "IND"} · ${no}</option>`;
      })
      .join("");
  }
  jump.value = String(index);
  jump.onchange = () => show(Number(jump.value));
  const wickets = deliveries.filter((b) => b.wicket).length;
  $("#over-info").textContent =
    active.overRuns +
    (active.overRuns === 1 ? " run" : " runs") +
    " · " +
    wickets +
    " wkts";
  const chart = $("#run-chart");
  const count = window.matchMedia("(max-width: 600px)").matches ? 10 : 20;
  const start = Math.max(1, Math.min(active.over - 5, 21 - count));
  const max = Math.max(12, ...Array.from(overs.values(), (b) => b.overRuns));
  if (chart.childElementCount !== count)
    chart.innerHTML = "<button><span></span><small></small></button>".repeat(
      count,
    );
  Array.from(chart.children).forEach((bar, i) => {
    const n = start + i,
      ball = overs.get(n);
    const runs = ball?.overRuns;
    bar.disabled = !ball;
    bar.title =
      "Over " + n + (ball ? " · " + runs + " runs" : " · Yet to play");
    bar.setAttribute("aria-label", bar.title);
    bar.setAttribute("aria-pressed", String(n === active.over));
    bar.firstChild.style.height = ball
      ? Math.max(3, Math.round((38 * runs) / max)) + "px"
      : "3px";
    bar.lastChild.textContent = n;
    bar.onclick = () => show(pages.indexOf(overKey(ball)));
  });
}
window.matchMedia("(max-width: 600px)").addEventListener("change", feed);

function celebrate(b) {
  const vs = $(".vs");
  vs.textContent = b.wicket
    ? "OUT"
    : b.kind === 6
      ? "SIX"
      : b.kind === 4
        ? "FOUR"
        : b.legal
          ? "+" + b.runs
          : b.kind;
  vs.classList.add("result", "k" + b.kind);
  setTimeout(() => {
    vs.textContent = "VS";
    vs.className = "vs";
  }, 1450);
}

let detailSeq;
function updateDetailNav() {
  const i = game.balls.findIndex((b) => b.seq === detailSeq);
  $("#prev-ball").disabled = i <= 0;
  $("#next-ball").disabled = i < 0 || i === game.balls.length - 1;
}
function inspect(seq) {
  const b = game.balls.find((x) => x.seq === seq);
  if (!b) return;
  detailSeq = seq;
  $("#detail-title").textContent =
    (b.innings === 1 ? "Australia" : "India") +
    " · Ball " +
    (b.over - 1) +
    "." +
    b.ball;
  $("#detail-body").innerHTML =
    `<div class="duel">${chip(b.kind)}<b>${b.bowler} to ${b.batter}</b></div>
    <p id="detail-line">${esc(b.commentary)}</p>
    <div class="stats"><div>Score<b>${b.score}/${b.wickets}</b></div><div>Over runs<b>${b.overRuns}</b></div><div>Run rate<b>${b.runRate}</b></div></div>`;
  updateDetailNav();
  if (!$("#delivery").open) $("#delivery").showModal();
}
for (const id of ["#strip", "#balls"])
  $(id).onclick = (e) => {
    const button = e.target.closest("[data-ball]");
    if (button) inspect(Number(button.dataset.ball));
  };
$("#dismiss").onclick = () => $("#delivery").close();
$("#prev-ball").onclick = () => inspect(detailSeq - 1);
$("#next-ball").onclick = () => inspect(detailSeq + 1);
$("#delivery").onkeydown = (e) => {
  if (e.key === "ArrowLeft") $("#prev-ball").click();
  if (e.key === "ArrowRight") $("#next-ball").click();
};
$("#cheers").onclick = (e) => {
  if (e.target.tagName !== "BUTTON") return;
  const input = $("#say input");
  if (input.value.length + e.target.textContent.length <= input.maxLength)
    input.value += e.target.textContent;
  input.focus();
};
function options() {
  const n = game.next;
  const key = JSON.stringify([n, game.pick, online]);
  if ($("#options").dataset.key === key) return;
  $("#options").dataset.key = key;
  $("#options").innerHTML = !n
    ? "<p>Predictions reopen next match.</p>"
    : `<p>How many runs in over <b>${n.over}</b> of ${n.innings === 1 ? "Australia" : "India"}’s innings?</p><div class="choices">${["0-5", "6-10", "11+"].map((k) => "<button " + (game.pick || !online ? "disabled" : "") + ' class="' + (game.pick === k ? "picked" : "") + '">' + k + "</button>").join("")}</div><div class="hint">${game.pick ? "Prediction saved · " + game.pick : "10 pts for correct · 3 pts for adjacent"}</div>`;
  $$(".choices button").forEach(
    (b) =>
      (b.onclick = async () => {
        if (!auth) return login();
        try {
          await api("predictions", { ...n, bucket: b.textContent });
          await sync();
          toast("Prediction saved");
        } catch (e) {
          toast(e.message);
        }
      }),
  );
}
function leaders(rows) {
  $("#leaders").innerHTML =
    rows
      .map(
        (x) =>
          "<p><span>" +
          x.rank +
          "</span>" +
          esc(x.name) +
          "<b>" +
          x.points +
          " pts</b></p>",
      )
      .join("") || "<p>Make the first prediction to join.</p>";
}
function messages() {
  $("#messages").innerHTML =
    chat
      .slice(-80)
      .map((m) => "<p><b>" + esc(m.name) + "</b> " + esc(m.text) + "</p>")
      .join("") || "<p>Start the conversation.</p>";
  $("#messages").scrollTop = $("#messages").scrollHeight;
}
let request = 0;
async function sync() {
  const id = ++request,
    s = await api("state");
  if (request !== id) return s.seq;
  if (game && game.seq > s.seq) return s.seq;
  game = s;
  localStorage.match = JSON.stringify(s);
  render();
  return s.seq;
}
function status(v) {
  online = v;
  $("#status").textContent = v ? "Live" : "Reconnecting";
  $("#status").classList.toggle("off", !v);
  if (game) options();
}
window.addEventListener("offline", () => {
  status(false);
  ws?.close();
});
async function connect() {
  if (!navigator.onLine) {
    status(false);
    setTimeout(connect,1200);
    return;
  }
  try {
    if (!game) {
      await sync();
      seq = game.seq;
    }
    const beforeConnect = game.seq;
    ws = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/ws?matchId=demo&since=" +
        seq,
    );
    let catchingUp = true;
    ws.onopen = async () => {
      status(true);
      try {
        const snapshotSeq = await sync();
        catchingUp=false;
        if (snapshotSeq > beforeConnect) showRecap(beforeConnect, snapshotSeq, true);
        if (seq > game.seq) await sync();
        leaders((await api("leaderboard")).leaderboard);
        chat = (await api("chat")).messages;
        messages();
      } catch {
        ws.close();
      }
    };
    ws.onclose = () => {
      status(false);
      setTimeout(connect, 1200);
    };
    ws.onmessage = ({ data }) => {
      const b = JSON.parse(data);
      if (b.type === "reaction") return floatReaction(b.emoji);
      if (b.type === "ball") {
        if (b.seq <= seq) return;
        if (b.seq !== seq + 1) {
          ws.close();
          return;
        }
        seq = b.seq;
        if (b.wicket && alerts && b.seq > game.seq)
          navigator.serviceWorker.ready.then((r) =>
            r.showNotification("Wicket! " + b.batter, {
              body: b.bowler + " strikes · " + b.score + "/" + b.wickets,
              icon: "/icon.svg",
            }),
          );
        if (b.seq > game.seq) {
          if (b.state && b.seq === game.seq + 1) {
            const { state, ...delivery } = b;
            const pick =
              JSON.stringify(state.next) === JSON.stringify(game.next)
                ? game.pick
                : null;
            game = {
              ...game,
              ...state,
              pick,
              seq: b.seq,
              balls: [
                ...(game.round === state.round ? game.balls : []),
                delivery,
              ],
            };
            localStorage.match = JSON.stringify(game);
            render();
            celebrate(b);
          } else if (!catchingUp) sync().catch(() => ws.close());
        }
      } else if (b.type === "summary") {
        const item = game.balls.find((x) => x.seq === b.seq);
        if (item) {
          item.highlights = b.highlights;
          feed();
        }
      } else if (b.type === "commentary") {
        const item = game.balls.find((x) => x.seq === b.seq);
        if (item) item.commentary = b.commentary;
        const p = $("#c" + b.seq);
        if (p) p.textContent = b.commentary;
        if (detailSeq === b.seq) $("#detail-line").textContent = b.commentary;
      } else if (b.type === "leaderboard") leaders(b.leaderboard);
      else if (b.type === "chat" && !chat.some((x) => x.id === b.id)) {
        chat.push(b);
        chat = chat.slice(-80);
        messages();
        if ($("#chat").hidden) $("#dot").className = "unread";
      }
    };
  } catch {
    status(false);
    if (!game) $("#score").textContent = "Unable to load match. Retrying…";
    setTimeout(connect, 1500);
  }
}
function tab(name) {
  for (const t of $$("[data-tab]")) {
    t.classList.toggle("active", t.dataset.tab === name);
    $("#" + t.dataset.tab).hidden = t.dataset.tab !== name;
  }
  if (name === "chat") {
    $("#dot").className = "";
    messages();
  }
  for (const t of $$("nav button"))
    t.classList.toggle(
      "active",
      t.dataset.go === (name === "chat" ? "chat" : "live"),
    );
}
for (const b of $$("[data-tab]")) b.onclick = () => tab(b.dataset.tab);
for (const b of $$("nav button"))
  b.onclick = () => {
    const go = b.dataset.go;
    if (go !== "picks") tab(go === "chat" ? "chat" : "feed");
    for (const t of $$("nav button")) t.classList.toggle("active", t === b);
    $(
      go === "live" ? "header" : go === "chat" ? "#stream" : "#picks",
    ).scrollIntoView({
      behavior: "smooth",
      block: go === "live" ? "start" : "center",
    });
  };
function account() {
  $("#fan-name").hidden = !auth;
  $("#fan-name").textContent = auth?.user.name || "";
  $("#account").textContent = auth ? "Log out" : "Sign in";
  $("#account").title = auth ? "Sign out" : "Sign in";
}
function login() {
  $("#error").textContent = "";
  $("#title").textContent = $("#login button").textContent = signup
    ? "Create account"
    : "Sign in";
  $("#switch").textContent = signup
    ? "Already registered? Sign in"
    : "New here? Create account";
  $("#login input").hidden = !signup;
  $("#login input").required = signup;
  $("dialog").showModal();
}
function clearSession() {
  auth = null;
  delete localStorage.auth;
  if (game) {
    game.pick = null;
    localStorage.match = JSON.stringify(game);
    options();
  }
  account();
}
$("#account").onclick = async () => {
  if (!auth) return login();
  const logout = api("auth/logout", {});
  clearSession();
  try {
    await logout;
    toast("Signed out");
  } catch {
    toast("Signed out locally. Could not revoke the server session.");
  }
};
window.addEventListener("storage", (e) => {
  if (e.key !== "auth") return;
  auth = JSON.parse(e.newValue || "null");
  account();
  sync().catch(() => {});
});
let recapId = 0;
function closeRecap() {
  recapId++;
  $("#recap").hidden = true;
  $("#show-recap").setAttribute("aria-expanded", "false");
}
async function showRecap(since, until, missed) {
  const id = ++recapId;
  $("#recap").hidden = false;
  $("#show-recap").setAttribute("aria-expanded", "true");
  const n = until - since;
  $("#recap-title").textContent =
    (missed ? "While you were away · " : "Match recap · ") +
    n +
    (n === 1 ? " delivery" : " deliveries");
  const content = $("#recap-text");
  content.textContent = "Checking the match history…";
  try {
    const data = await api("recap", { since, until });
    if (id !== recapId) return;
    content.innerHTML =
      "<p>" +
      esc(data.summary) +
      " " +
      esc(data.score) +
      "</p><b>" +
      (data.ai ? "AI highlight" : "Highlight") +
      "</b> " +
      esc(data.headline);
  } catch {
    if (id !== recapId) return;
    content.innerHTML = "Recap unavailable. <button>Retry</button>";
    content.querySelector("button").onclick = () =>
      showRecap(since, until, missed);
  }
}
$("#hide-recap").onclick = closeRecap;
$("#show-recap").onclick = () => {
  if (!$("#recap").hidden) return closeRecap();
  if (!game || !online) return toast("Reconnect to load the recap.");
  showRecap(Math.max(game.balls[0].seq - 1, game.seq - 12), game.seq, false);
};
function floatReaction(emoji) {
  const box = $("#floaters");
  if (box.childElementCount >= 12) box.firstChild.remove();
  const item = document.createElement("span");
  item.textContent = emoji;
  item.style.left = 8 + Math.random() * 82 + "%";
  box.append(item);
  setTimeout(() => item.remove(), 2300);
}
$("#reactions").onclick = async (e) => {
  if (e.target.tagName !== "BUTTON") return;
  if (!auth) return login();
  if (!online) return toast("Reconnect to send reactions.");
  try {
    await api("reactions", { emoji: e.target.textContent });
  } catch (err) {
    toast(err.message);
  }
};
$("#switch").onclick = () => {
  signup = !signup;
  login();
};
$("#close").onclick = () => $("dialog").close();
$("#login").onsubmit = async (e) => {
  e.preventDefault();
  const [name, email, password] = $$("#login input");
  try {
    auth = await api("auth/" + (signup ? "signup" : "login"), {
      name: name.value,
      email: email.value,
      password: password.value,
    });
    localStorage.auth = JSON.stringify(auth);
    account();
    $("dialog").close();
    e.target.reset();
    await sync();
  } catch (e) {
    $("#error").textContent = e.message;
  }
};
$("#say").onsubmit = async (e) => {
  e.preventDefault();
  if (!auth) return login();
  const input = $("#say input");
  input.disabled = true;
  try {
    await api("chat", { text: input.value });
    input.value = "";
  } catch (e) {
    toast(e.message);
  } finally {
    input.disabled = false;
    input.focus();
  }
};
let qid = 0;
$("#ask").onsubmit = async (e) => {
  e.preventDefault();
  const id = ++qid;
  $("#answer").textContent = "Checking the scorecard…";
  try {
    const { answer } = await api("ask", { question: $("#ask input").value });
    if (id === qid) $("#answer").textContent = answer;
  } catch (e) {
    $("#answer").textContent = e.message;
  }
};
for (const b of $$(".prompts button"))
  b.onclick = () => {
    $("#ask input").value = b.textContent;
    $("#ask").requestSubmit();
  };
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
$("#voice").hidden = !Speech;
$("#voice").onclick = () => {
  const rec = new Speech();
  rec.lang = "en-IN";
  rec.onresult = (e) => {
    $("#ask input").value = e.results[0][0].transcript;
    $("#ask").requestSubmit();
  };
  rec.onerror = () => toast("Voice input unavailable");
  rec.start();
  toast("Listening…");
};
$("#alerts").onclick = async () => {
  if (
    !("Notification" in window) ||
    !navigator.serviceWorker ||
    (await Notification.requestPermission()) !== "granted"
  )
    return toast("Allow browser notifications for wicket alerts.");
  alerts = !alerts;
  $("#alerts").classList.toggle("enabled", alerts);
  toast(alerts ? "Wicket alerts on while open" : "Wicket alerts off");
};
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
account();
render();
connect();
