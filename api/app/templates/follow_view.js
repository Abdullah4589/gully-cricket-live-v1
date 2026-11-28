function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
}

function roundHalfAway(numerator, denominator) {
  const negative = numerator < 0 !== denominator < 0;
  const scaled = BigInt(Math.abs(numerator)) * 100n;
  const divisor = BigInt(Math.abs(denominator));
  const quotient = scaled / divisor;
  const remainder = scaled % divisor;
  const rounded = remainder * 2n >= divisor ? quotient + 1n : quotient;
  const magnitude = Number(rounded) / 100;
  return negative ? -magnitude : magnitude;
}

function strikeRate(runs, balls) {
  if (!balls) return "-";
  return String(roundHalfAway(runs * 100, balls));
}

function economy(runs, legalBalls) {
  if (!legalBalls) return "-";
  return String(roundHalfAway(runs * 6, legalBalls));
}

function inningsCrr(innings) {
  const legal = innings.overs.overs * 6 + innings.overs.balls;
  if (!legal) return null;
  return String(roundHalfAway(innings.runs * 6, legal));
}

function tokenRuns(token, rules) {
  let body = token === "W" ? "0" : token.endsWith("W") ? token.slice(0, -1) : token;
  if (body === "wd") return rules.wide_runs;
  if (body.startsWith("wd+")) return rules.wide_runs + Number(body.slice(3));
  if (body === "nb") return rules.no_ball_runs;
  if (body.startsWith("nb+")) return rules.no_ball_runs + Number(body.slice(3));
  if (body.endsWith("lb")) return Number(body.slice(0, -2));
  if (body.endsWith("b")) return Number(body.slice(0, -1));
  return Number(body);
}

function overTotal(tokens, rules) {
  return tokens.reduce((sum, token) => sum + tokenRuns(token, rules), 0);
}

function teamName(state, id) {
  const team = state.teams.find((item) => item.id === id);
  return team ? team.name : id;
}

function teamMonogram(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name || "GC").slice(0, 2).toUpperCase();
}

function cardName(innings, playerId) {
  if (!playerId) return "";
  const row = innings.batting.find((item) => item.player_id === playerId)
    || innings.bowling.find((item) => item.player_id === playerId);
  return row ? row.name : playerId;
}

function resultText(state) {
  const result = state.result;
  if (!result) return "";
  if (result.tie) return "Match tied";
  const unit = result.margin === 1 ? result.margin_unit.slice(0, -1) : result.margin_unit;
  return teamName(state, result.winner_team_id) + " won by " + result.margin + " " + unit;
}

function tossText(state) {
  const toss = state.toss;
  return teamName(state, toss.winner_team_id) + " won the toss and chose to " + toss.decision;
}

function tokenClass(token) {
  const s = String(token);
  if (s.endsWith("W")) return "token wicket";
  if (s === "6" || s.startsWith("nb+6")) return "token six";
  if (s === "4" || s.startsWith("nb+4")) return "token four";
  if (s.startsWith("wd") || s.startsWith("nb") || s.endsWith("b") || s.endsWith("lb")) return "token extra";
  if (s === "0") return "token dot";
  return "token";
}

function tokenHtml(token) {
  return '<span class="' + tokenClass(token) + '">' + esc(token) + "</span>";
}

function creaseHtml(state, latest) {
  if (!latest || !state.striker_id) return "";
  const striker = latest.batting.find((row) => row.player_id === state.striker_id);
  const nonStriker = state.non_striker_id
    ? latest.batting.find((row) => row.player_id === state.non_striker_id)
    : null;
  const bowler = latest.bowling.find((row) => row.player_id === state.bowler_id);
  const strikerRuns = striker ? striker.runs : 0;
  const strikerBalls = striker ? striker.balls : 0;
  let nonStrikerHtml;
  if (!state.non_striker_id) {
    nonStrikerHtml = '<p class="crease-line"><span class="role">Non-striker</span> <span class="who">batting alone</span></p>';
  } else {
    const runs = nonStriker ? nonStriker.runs : 0;
    const balls = nonStriker ? nonStriker.balls : 0;
    nonStrikerHtml = '<p class="crease-line"><span class="role">Non-striker</span> <span class="who">' +
      esc(cardName(latest, state.non_striker_id)) + "</span> <strong>" + runs + " (" + balls +
      ")</strong> <span class=\"rate\">SR " + strikeRate(runs, balls) + "</span></p>";
  }
  const figures = bowler
    ? bowler.overs.display + "-" + bowler.maidens + "-" + bowler.runs + "-" + bowler.wickets
    : "0.0-0-0-0";
  const legal = bowler ? bowler.overs.overs * 6 + bowler.overs.balls : 0;
  const bowlerName = bowler ? bowler.name : (state.bowler_id || "—");
  const pair = latest.partnerships[latest.partnerships.length - 1];
  const pairText = pair ? (pair.runs + " (" + pair.balls + ")") : "0 (0)";
  return '<section class="card crease" data-section="live"><div class="card-head"><h2>At the crease</h2></div>' +
    '<p class="crease-line is-striker"><span class="role">Striker *</span> <span class="who">' +
    esc(cardName(latest, state.striker_id)) + "</span> <strong>" + strikerRuns + " (" + strikerBalls +
    ")</strong> <span class=\"rate\">SR " + strikeRate(strikerRuns, strikerBalls) + "</span></p>" +
    nonStrikerHtml +
    '<p class="crease-line"><span class="role">Bowler</span> <span class="who">' + esc(bowlerName) +
    "</span> <strong>" + esc(figures) + "</strong> <span class=\"rate\">Econ " +
    economy(bowler ? bowler.runs : 0, legal) + "</span></p>" +
    '<p class="crease-line"><span class="role">Partnership</span> <strong>' + pairText + "</strong></p></section>";
}

function recentOversHtml(state, latest) {
  if (!latest || !latest.overs_timeline.length) {
    return '<section class="card over-row" data-section="overs"><div class="card-head"><h2>Recent overs</h2></div><p class="empty">No balls yet</p></section>';
  }
  const timeline = latest.overs_timeline;
  const start = Math.max(0, timeline.length - 4);
  const rows = timeline.slice(start).map((over, index) => {
    const number = start + index + 1;
    return '<div class="over-line"><span class="over-label">Over ' + number + '</span><div class="tokens">' +
      over.map(tokenHtml).join("") + '</div><strong class="over-total">' +
      overTotal(over, state.rules) + "</strong></div>";
  }).join("");
  return '<section class="card over-row" data-section="overs"><div class="card-head"><h2>Recent overs</h2></div>' + rows + "</section>";
}

function partnershipRows(innings) {
  return innings.partnerships.map((pair) => {
    let batters = esc(cardName(innings, pair.batter1_id)) + " " + pair.batter1_runs + " (" + pair.batter1_balls + ")";
    if (pair.batter2_id) {
      batters += ", " + esc(cardName(innings, pair.batter2_id)) + " " + pair.batter2_runs + " (" + pair.batter2_balls + ")";
    }
    return "<tr><td>" + pair.wicket + "</td><td>" + batters + "</td><td>" + pair.runs + " (" + pair.balls + ")</td></tr>";
  }).join("");
}

function inningsHtml(state, innings, index, totalCount) {
  const fow = innings.fall_of_wickets.length
    ? innings.fall_of_wickets.map((item) => {
        const batter = innings.batting.find((row) => row.player_id === item.batter_id);
        return item.wicket + "-" + item.runs + " (" + esc(batter ? batter.name : item.batter_id) + ")";
      }).join(", ")
    : "none yet";
  const batting = innings.batting.map((row) =>
    '<tr class="' + (row.out ? "out" : "not-out") + '"><td><span class="name">' + esc(row.name) +
    '</span><span class="how">' + esc(row.dismissal) + "</span></td><td class=\"num bold\">" + row.runs +
    "</td><td class=\"num\">" + row.balls + "</td><td class=\"num\">" + row.fours + "</td><td class=\"num\">" + row.sixes +
    "</td><td class=\"num\">" + strikeRate(row.runs, row.balls) + "</td></tr>"
  ).join("");
  const bowling = innings.bowling.length
    ? '<div class="table-wrap"><table><thead><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Econ</th></tr></thead><tbody>' +
      innings.bowling.map((row) => {
        const legal = row.overs.overs * 6 + row.overs.balls;
        return "<tr><td class=\"bold\">" + esc(row.name) + "</td><td class=\"num\">" + esc(row.overs.display) + "</td><td class=\"num\">" +
          row.maidens + "</td><td class=\"num\">" + row.runs + "</td><td class=\"num bold\">" + row.wickets + "</td><td class=\"num\">" +
          economy(row.runs, legal) + "</td></tr>";
      }).join("") + "</tbody></table></div>"
    : '<p class="empty">Yet to bowl</p>';
  const rate = inningsCrr(innings);
  const target = innings.target ? " · Target " + innings.target : "";
  const crr = rate ? " · CRR " + rate : "";
  const openAttr = index === totalCount - 1 ? " open" : "";
  return '<details class="card block" data-section="scorecard"' + openAttr + '>' +
    '<summary class="block-head"><div class="block-title"><span class="badge-inn">Innings ' + innings.innings_number + '</span>' +
    '<strong>' + esc(teamName(state, innings.batting_team_id)) + '</strong></div>' +
    '<strong class="block-score">' + innings.runs + "/" + innings.wickets + " <span>(" + esc(innings.overs.display) + ")</span></strong></summary>" +
    '<div class="block-body">' +
    '<p class="facts">Extras Wd ' + innings.extras.wide + " · Nb " + innings.extras.no_ball +
    " · B " + innings.extras.bye + " · Lb " + innings.extras.leg_bye + " · Total " + innings.extras.total +
    target + crr + "</p>" +
    '<p class="facts">Fall of wickets: ' + fow + "</p>" +
    '<div class="cards"><div><h3>Batting</h3><div class="table-wrap"><table><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>' +
    batting + "</tbody></table></div></div><div><h3>Bowling</h3>" + bowling + "</div></div>" +
    '<h3>Partnerships</h3><div class="table-wrap"><table><thead><tr><th>Wkt</th><th>Batters</th><th>Runs</th></tr></thead><tbody>' +
    partnershipRows(innings) + "</tbody></table></div></div></details>";
}

function teamBannerRows(state) {
  const latest = state.innings.length ? state.innings[state.innings.length - 1] : null;
  return state.teams.map((team) => {
    const inn = state.innings.find((item) => item.batting_team_id === team.id);
    const active = latest && latest.batting_team_id === team.id && state.status !== "complete";
    const score = inn
      ? '<span class="team-score">' + inn.runs + "/" + inn.wickets + '</span><span class="team-overs">(' + esc(inn.overs.display) + ' ov)</span>'
      : '<span class="team-overs">Yet to bat</span>';
    return '<div class="team-row' + (active ? " is-batting" : "") + '">' +
      '<div class="team-id"><span class="monogram">' + esc(teamMonogram(team.name)) + '</span><span class="team-name">' + esc(team.name) + '</span>' +
      (active ? '<span class="bat-dot" aria-label="Batting"></span>' : "") + '</div>' +
      '<div class="team-fig">' + score + '</div></div>';
  }).join("");
}

function boardHtml(state) {
  const latest = state.innings.length ? state.innings[state.innings.length - 1] : null;
  const bits = [];
  if (state.runs_needed !== null && state.runs_needed !== undefined) bits.push("Need " + state.runs_needed);
  if (state.crr !== null && state.crr !== undefined) bits.push("CRR " + state.crr);
  if (state.rrr !== null && state.rrr !== undefined) bits.push("RRR " + state.rrr);
  const result = resultText(state);
  const statusLabel = state.status.replaceAll("_", " ");

  const scoreHero = latest
    ? '<p class="score">' + latest.runs + "/" + latest.wickets + "</p>"
    : '<p class="score">–</p>';

  const hero = '<section class="card hero">' +
    '<div class="hero-top"><span class="kicker">Gully Cricket · ' + state.overs + ' overs</span>' +
    '<span class="status-pill">' + esc(statusLabel) + '<span id="live" class="live"></span></span></div>' +
    '<h1 class="sr-only">' + esc(state.teams[0].name) + ' vs ' + esc(state.teams[1].name) + '</h1>' +
    scoreHero +
    '<div class="team-strip">' + teamBannerRows(state) + '</div>' +
    (bits.length ? '<p class="rates">' + esc(bits.join(" · ")) + '</p>' : "") +
    (result ? '<p class="result">' + esc(result) + '</p>' : "") +
    '<p class="meta toss">' + esc(tossText(state)) + '</p>' +
    '</section>';

  const nav = '<nav class="tab-bar" aria-label="Match sections">' +
    '<button type="button" class="tab is-active" data-tab="all">All</button>' +
    '<button type="button" class="tab" data-tab="live">Live</button>' +
    '<button type="button" class="tab" data-tab="scorecard">Scorecard</button>' +
    '<button type="button" class="tab" data-tab="overs">Overs</button>' +
    '</nav>';

  const scorecardHtml = state.innings.length
    ? state.innings.map((innings, index) => inningsHtml(state, innings, index, state.innings.length)).join("")
    : '<section class="card block" data-section="scorecard"><p class="empty">Waiting for the openers</p></section>';

  return hero + nav +
    '<div class="dashboard">' +
    '<div class="col-main">' + scorecardHtml + '</div>' +
    '<aside class="col-rail">' + creaseHtml(state, latest) + recentOversHtml(state, latest) + '</aside>' +
    '</div>';
}

/**
 * Compute sunrise & sunset in local minutes from midnight using NOAA solar
 * position approximations. Falls back cleanly to 06:00–18:00 at polar extremes.
 */
function solarWindowMinutes(date, latDeg, lonDeg) {
  const rad = Math.PI / 180;
  const start = new Date(date.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((date - start) / 86400000);
  const gamma = (2 * Math.PI / 365) * (dayOfYear - 1);
  const eqTime = 229.18 * (
    0.000075
    + 0.001868 * Math.cos(gamma)
    - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma)
    - 0.040849 * Math.sin(2 * gamma)
  );
  const decl = 0.006918
    - 0.399912 * Math.cos(gamma)
    + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma)
    + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma)
    + 0.00148 * Math.sin(3 * gamma);
  const lat = latDeg * rad;
  const cosHa = (Math.cos(90.833 * rad) / (Math.cos(lat) * Math.cos(decl))) - Math.tan(lat) * Math.tan(decl);
  if (cosHa < -1 || cosHa > 1 || Number.isNaN(cosHa)) {
    return { sunrise: 360, sunset: 1080 };
  }
  const haDeg = Math.acos(cosHa) / rad;
  const tzOffsetMin = -date.getTimezoneOffset();
  const sunrise = 720 - 4 * (lonDeg + haDeg) - eqTime + tzOffsetMin;
  const sunset = 720 - 4 * (lonDeg - haDeg) - eqTime + tzOffsetMin;
  return { sunrise, sunset };
}

function isDarkBySun(date, latDeg, lonDeg) {
  const nowMin = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  const win = solarWindowMinutes(date, latDeg, lonDeg);
  return nowMin < win.sunrise || nowMin >= win.sunset;
}
