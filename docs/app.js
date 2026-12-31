const dataManifestUrl = "./data/manifest.json";
const managerIdentitiesUrl = "./data/managers.json";
const leagueUpdatesManifestUrl = "./data/league_updates/updates.json";
const leagueUpdatesBaseUrl = "./data/league_updates/";
const leagueHistoryUrl = "./data/league-history.json";
const championsLeagueUrl = "./data/champions-league.json";

const seasonContext = {
  currentSeason: null,
  selectedSeason: null,
  seasons: [],
  identities: [],
  data: null,
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
}

function formatCount(value, fallback = "—") {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  const num = Number(value);

  if (!Number.isFinite(num)) {
    return fallback;
  }

  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(num);
}

function formatFixed(value, digits = 1, fallback = "—") {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  const num = Number(value);

  if (!Number.isFinite(num)) {
    return fallback;
  }

  return num.toFixed(digits);
}

function fplTeamValueToMillion(value) {
  if (value == null || value === "") {
    return null;
  }

  const n = Number(value);

  return Number.isFinite(n) ? n / 10 : null;
}

function formatTopPercentOfAllManagers(overallRank, totalPlayers) {
  if (
    overallRank == null ||
    totalPlayers == null ||
    !Number.isFinite(Number(totalPlayers)) ||
    !Number.isFinite(Number(overallRank)) ||
    totalPlayers <= 0 ||
    overallRank <= 0
  ) {
    return null;
  }

  return formatFixed((overallRank / totalPlayers) * 100, 1);
}

function formatGeneratedAt(value) {
  if (!value) {
    return "No data fetched yet";
  }

  return `Updated ${new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value))}`;
}

function inlineMarkdown(value) {
  return escapeHtml(value).replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
}

function markdownToHtml(markdown) {
  const lines = markdown.split(/\r?\n/);
  const html = [];
  let listItems = [];

  function flushList() {
    if (listItems.length > 0) {
      html.push(`<ul>${listItems.map((item) => `<li>${inlineMarkdown(item)}</li>`).join("")}</ul>`);
      listItems = [];
    }
  }

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed) {
      flushList();
      continue;
    }

    if (trimmed.startsWith("- ")) {
      listItems.push(trimmed.slice(2));
      continue;
    }

    flushList();

    if (trimmed.startsWith("### ")) {
      html.push(`<h3>${inlineMarkdown(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith("## ")) {
      html.push(`<h2>${inlineMarkdown(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith("# ")) {
      html.push(`<h1>${inlineMarkdown(trimmed.slice(2))}</h1>`);
    } else {
      html.push(`<p>${inlineMarkdown(trimmed)}</p>`);
    }
  }

  flushList();

  return html.join("");
}

function formatDeadlineInLocalTime(ms) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(ms));
}

function parseCountdownParts(ms) {
  if (ms <= 0) {
    return null;
  }

  const totalSec = Math.floor(ms / 1000);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60) % 60;
  const hour = Math.floor(totalSec / 3600) % 24;
  const day = Math.floor(totalSec / 86400);

  return { day, hour, min, sec };
}

function applyCountdownToDom(el, parts) {
  el.querySelector('[data-part="d"]').textContent = String(parts.day);
  el.querySelector('[data-part="h"]').textContent = String(parts.hour).padStart(2, "0");
  el.querySelector('[data-part="m"]').textContent = String(parts.min).padStart(2, "0");
  el.querySelector('[data-part="s"]').textContent = String(parts.sec).padStart(2, "0");
  el.setAttribute(
    "aria-label",
    `${parts.day} days, ${parts.hour} hours, ${parts.min} minutes, ${parts.sec} seconds until the deadline`,
  );
}

function nextGameweekDeadline(data) {
  const gameweeks = Array.isArray(data?.gameweeks) ? data.gameweeks : [];
  const now = Date.now();

  const parsed = gameweeks
    .map((gw) => ({
      gw,
      ms: Date.parse(gw?.deadlineTime),
    }))
    .filter((row) => Number.isFinite(row.ms));

  const labeled = (row) => ({
    ms: row.ms,
    id: row.gw.id,
    name: row.gw.name ?? (row.gw.id != null ? `Gameweek ${row.gw.id}` : "Gameweek"),
  });

  const flaggedNext = parsed.find((row) => row.gw.isNext && row.ms > now);

  if (flaggedNext) {
    return labeled(flaggedNext);
  }

  const upcoming = parsed.filter((row) => row.ms > now).sort((a, b) => a.ms - b.ms);

  return upcoming[0] ? labeled(upcoming[0]) : null;
}

function startGameweekDeadlineCountdown(data) {
  const el = document.querySelector("#gw-deadline-countdown");
  const datetimeEl = document.querySelector("#gw-deadline-datetime");
  const headingEl = document.querySelector("#gw-deadline-heading");
  const deadline = nextGameweekDeadline(data);

  if (!el) {
    return;
  }

  if (!deadline) {
    if (headingEl) {
      headingEl.textContent = "Gameweek deadline";
    }

    if (datetimeEl) {
      datetimeEl.textContent = "";
    }

    el.classList.add("gw-deadline-countdown--done");
    el.removeAttribute("aria-label");
    el.textContent = "No upcoming gameweek deadline.";
    return;
  }

  if (headingEl) {
    headingEl.textContent = `${deadline.name} deadline`;
  }

  if (datetimeEl) {
    datetimeEl.textContent = formatDeadlineInLocalTime(deadline.ms);
  }

  const tick = () => {
    const remaining = deadline.ms - Date.now();

    if (remaining <= 0) {
      el.classList.add("gw-deadline-countdown--done");
      el.removeAttribute("aria-label");
      el.textContent = "Deadline has passed — good luck this gameweek.";
      return false;
    }

    const parts = parseCountdownParts(remaining);

    if (!parts) {
      return false;
    }

    applyCountdownToDom(el, parts);
    return true;
  };

  if (!tick()) {
    return;
  }

  const id = window.setInterval(() => {
    if (!tick()) {
      window.clearInterval(id);
    }
  }, 1000);
}

function leagueUpdateAssetUrl(relativePath) {
  const encoded = String(relativePath)
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  return `${leagueUpdatesBaseUrl}${encoded}`;
}

function renderLeagueUpdatePdf(relativePath, { compact = false } = {}) {
  const url = leagueUpdateAssetUrl(relativePath);
  const frameClass = compact ? "pdf-frame pdf-frame--compact" : "pdf-frame";

  return `<p><a class="button-link" href="${escapeHtml(url)}">Open PDF</a></p>
    <object class="${frameClass}" data="${escapeHtml(url)}" type="application/pdf">
      <p>
        Your browser could not display the PDF inline.
        <a href="${escapeHtml(url)}">Open the update PDF instead.</a>
      </p>
    </object>`;
}

function renderLeagueUpdateEntry(update, { compactPdf = false } = {}) {
  if (!update.pdf) {
    throw new Error("Update has no PDF");
  }

  return renderLeagueUpdatePdf(update.pdf, { compact: compactPdf });
}

function formatSeasonName(season) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(season ?? ""));

  if (match) {
    return `${match[1]}/${match[2]}`;
  }

  return season;
}

function formatLeagueUpdatePublished(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);

  if (!match) {
    return isoDate;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  return `${month}/${day}/${String(year).slice(-2)}`;
}

function leagueUpdateLabel(update) {
  if (update.label) {
    return update.label;
  }

  if (update.gameweek != null) {
    return `Gameweek ${update.gameweek}`;
  }

  if (update.published) {
    return formatLeagueUpdatePublished(update.published);
  }

  return "League update";
}

function leagueUpdateStatusText(update) {
  const label = leagueUpdateLabel(update);
  const date = update.published ? formatLeagueUpdatePublished(update.published) : "";

  if (date && date !== label) {
    return `${label} · ${date}`;
  }

  return label;
}

function leagueUpdateHeadingId(update) {
  const parts = [update.seasonKey, update.published, update.gameweek, leagueUpdateLabel(update)]
    .filter((value) => value != null && value !== "")
    .map((value) => String(value).replace(/\s+/g, "-").toLowerCase());

  return `league-update-${parts.join("-")}`;
}

function compareUpdatesByPublished(a, b) {
  return String(a.published ?? "").localeCompare(String(b.published ?? ""));
}

function resolveLeagueUpdatePdfPath(seasonKey, pdf) {
  const path = String(pdf ?? "");

  if (!path || path.includes("/")) {
    return path;
  }

  return seasonKey ? `${seasonKey}/${path}` : path;
}

function normalizeSeasonEntry(season) {
  if (typeof season === "string") {
    return { key: season, name: formatSeasonName(season) };
  }

  const key = season?.key;

  if (!key) {
    return null;
  }

  return { key, name: season.name ?? formatSeasonName(key) };
}

async function fetchSeasonLeagueUpdates(season) {
  const url = leagueUpdateAssetUrl(`${season.key}/updates.json`);
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`${season.key}: ${response.status} ${response.statusText}`);
  }

  const manifest = await response.json();
  const updates = Array.isArray(manifest.updates) ? manifest.updates : [];
  const seasonName = (manifest.season ? formatSeasonName(manifest.season) : null) || season.name;

  return updates
    .filter((update) => update?.pdf)
    .map((update) => ({
      ...update,
      seasonKey: season.key,
      seasonName,
      pdf: resolveLeagueUpdatePdfPath(season.key, update.pdf),
    }));
}

async function loadLeagueUpdates() {
  const response = await fetch(leagueUpdatesManifestUrl);

  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }

  const manifest = await response.json();
  const seasons = Array.isArray(manifest.seasons)
    ? manifest.seasons.map(normalizeSeasonEntry).filter(Boolean)
    : [];

  if (seasons.length) {
    const nested = await Promise.all(seasons.map(fetchSeasonLeagueUpdates));
    return nested.flat().sort((left, right) => compareUpdatesByPublished(right, left));
  }

  const updates = Array.isArray(manifest.updates) ? manifest.updates.filter((update) => update?.pdf) : [];

  return updates.sort((left, right) => compareUpdatesByPublished(right, left));
}

function groupUpdatesBySeason(updates) {
  const groups = [];

  for (const update of updates) {
    const key = update.seasonKey ?? "";
    const last = groups[groups.length - 1];

    if (!last || last.key !== key) {
      groups.push({
        key,
        name: update.seasonName ?? formatSeasonName(key) ?? "Previous updates",
        updates: [update],
      });
    } else {
      last.updates.push(update);
    }
  }

  return groups;
}

function renderLeagueUpdateArchiveEntry(update) {
  const label = leagueUpdateLabel(update);
  const headingId = leagueUpdateHeadingId(update);
  const date = update.published ? formatLeagueUpdatePublished(update.published) : "";
  const dateMarkup = date && date !== label
    ? ` <span class="league-update-past-date">${escapeHtml(date)}</span>`
    : "";

  return `<section class="league-update-past" aria-labelledby="${escapeHtml(headingId)}">
        <h3 class="league-update-past-heading" id="${escapeHtml(headingId)}">${escapeHtml(label)}${dateMarkup}</h3>
        <div class="league-update">${renderLeagueUpdateEntry(update, { compactPdf: true })}</div>
      </section>`;
}

function renderLeagueUpdateArchive(updates) {
  const groups = groupUpdatesBySeason(updates);

  return groups
    .map((group) => {
      const heading = group.name
        ? `<h3 class="league-update-archive-heading">${escapeHtml(group.name)}</h3>`
        : "";
      const sections = group.updates.map(renderLeagueUpdateArchiveEntry).join("");

      return `<section class="league-update-season">${heading}${sections}</section>`;
    })
    .join("");
}

async function renderHomePage() {
  const status = document.querySelector("#league-update-status");
  const container = document.querySelector("#league-update");
  const archive = document.querySelector("#league-update-archive");

  if (!status || !container) {
    return;
  }

  try {
    const updates = await loadLeagueUpdates();

    if (!updates.length) {
      throw new Error("No league updates listed");
    }

    const [latest, ...earlier] = updates;

    status.textContent = leagueUpdateStatusText(latest);
    container.innerHTML = renderLeagueUpdateEntry(latest);

    if (archive) {
      if (!earlier.length) {
        archive.hidden = true;
        archive.innerHTML = "";
      } else {
        archive.hidden = false;
        archive.innerHTML = renderLeagueUpdateArchive(earlier);
      }
    }
  } catch (error) {
    status.textContent = "No update found";

    if (archive) {
      archive.hidden = true;
      archive.innerHTML = "";
    }

    container.innerHTML = `<p>Could not load the latest league update: ${escapeHtml(error.message)}</p>`;
  }
}

function lastCompletedGameweek(data) {
  const list = data.gameweeks;

  if (Array.isArray(list) && list.length) {
    const finishedIds = list.filter((g) => g.isFinished).map((g) => g.id);

    if (finishedIds.length) {
      return Math.max(...finishedIds);
    }
  }

  const cur = data.currentGameweek != null && Number.isFinite(Number(data.currentGameweek)) ? Number(data.currentGameweek) : null;

  if (cur != null && cur > 1) {
    return cur - 1;
  }

  return null;
}

function netGameweekScore(manager, gw) {
  const ev = manager?.eventDetails?.find((e) => e.event === gw);
  const h = ev?.entryHistory;

  if (h?.points == null || !Number.isFinite(Number(h.points))) {
    return null;
  }

  const raw = Number(h.points);
  const hit = Number(h.event_transfers_cost) || 0;

  return raw - hit;
}

function computeManagerOfTheWeek(data) {
  const gw = lastCompletedGameweek(data);

  if (gw == null) {
    return null;
  }

  const gwMeta = data.gameweeks?.find((g) => g.id === gw);
  const gwLabel = gwMeta?.name ?? `Gameweek ${gw}`;
  const managers = data.managers ?? [];
  const scored = managers
    .map((manager) => {
      const score = netGameweekScore(manager, gw);

      if (score == null) {
        return null;
      }

      return { manager, score };
    })
    .filter(Boolean);

  if (!scored.length) {
    return null;
  }

  const maxScore = Math.max(...scored.map((s) => s.score));
  const winners = scored
    .filter((s) => s.score === maxScore)
    .sort((a, b) => a.manager.id - b.manager.id);

  return { gw, gwLabel, maxScore, winners };
}

function renderManagerOfTheWeekHome(data) {
  const status = document.querySelector("#motw-home-status");
  const body = document.querySelector("#motw-home");

  if (!status || !body) {
    return;
  }

  const result = computeManagerOfTheWeek(data);

  if (!result) {
    status.textContent = "No completed gameweek scores yet.";
    body.innerHTML = "";

    return;
  }

  const { gwLabel, maxScore, winners } = result;
  const joint = winners.length > 1 ? ` · ${formatCount(winners.length)} tied` : "";

  status.textContent = `${gwLabel} · ${formatCount(maxScore)} pts${joint}`;

  body.innerHTML = winners
    .map(({ manager }) => {
      const team = teamForEntry(data, manager.id);
      const teamName = team?.entryName ?? `Team ${manager.id}`;
      const playerName = team?.playerName ?? "";
      const divs = divisionLabels(data, manager.divisions ?? []).filter(Boolean).join(", ");
      const metaBits = [playerName, divs].filter(Boolean);
      const meta = metaBits.length ? metaBits.join(" · ") : "";

      return `<article class="motw-home-winner">
        <div class="motw-home-winner-name">${teamLink(manager.id, teamName)}</div>
        ${meta ? `<p class="motw-home-winner-meta">${escapeHtml(meta)}</p>` : ""}
      </article>`;
    })
    .join("");
}

function latestGameweek(manager) {
  if (Array.isArray(manager.gameweeks)) {
    return [...manager.gameweeks].reverse().find((gameweek) => gameweek.points != null);
  }

  if (Array.isArray(manager.eventDetails)) {
    return [...manager.eventDetails].reverse().find((event) => event.entryHistory?.points != null);
  }

  return null;
}

function totalPointsAtGameweek(manager, gw) {
  if (manager?.eventDetails?.length == null) {
    return null;
  }

  const ev = manager.eventDetails.find((e) => e.event === gw);
  const tp = ev?.entryHistory?.total_points;

  if (tp == null || !Number.isFinite(Number(tp))) {
    return null;
  }

  return Number(tp);
}

function divisionChartGameweekBounds(league, data) {
  let minGw = null;
  let maxGw = 0;

  for (const team of league.standings) {
    const m = data.managers.find((c) => c.id === team.entryId);
    if (!m?.eventDetails) {
      continue;
    }

    for (const ev of m.eventDetails) {
      if (ev.event == null) {
        continue;
      }

      const played = ev.entryHistory?.points != null;

      if (played) {
        minGw = minGw == null ? ev.event : Math.min(minGw, ev.event);
        maxGw = Math.max(maxGw, ev.event);
      }
    }
  }

  if (minGw == null) {
    return null;
  }

  const cap =
    data.currentGameweek != null && Number.isFinite(Number(data.currentGameweek))
      ? Number(data.currentGameweek)
      : null;

  if (cap != null) {
    maxGw = Math.min(maxGw, cap);
  }

  minGw = Math.max(1, minGw);

  if (maxGw < minGw) {
    return null;
  }

  return { minGw, maxGw };
}

function formatGameweekPoints(gameweek) {
  const points = gameweek?.points ?? gameweek?.entryHistory?.points ?? null;
  const transferCost =
    gameweek?.transferCost ?? gameweek?.entryHistory?.event_transfers_cost ?? null;

  if (points === null) {
    return "-";
  }

  const pointsStr = formatCount(points, "-");

  if (!transferCost) {
    return pointsStr;
  }

  return `${pointsStr} (-${formatCount(transferCost, "-")})`;
}

function parseGameweekRange(value) {
  if (value == null || value === "") {
    return null;
  }

  const parts = String(value)
    .trim()
    .split(/\s*-\s*/)
    .map((part) => Number(part.trim()));

  if (parts.length === 1 && Number.isFinite(parts[0])) {
    return { start: parts[0], end: parts[0] };
  }

  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    return {
      start: Math.min(parts[0], parts[1]),
      end: Math.max(parts[0], parts[1]),
    };
  }

  return null;
}

function sumPointsInGameweekRange(manager, range, throughEventId = null) {
  if (!manager || !range || !Array.isArray(manager.eventDetails)) {
    return null;
  }

  const endInclusive =
    throughEventId != null && Number.isFinite(throughEventId)
      ? Math.min(range.end, throughEventId)
      : range.end;

  if (range.start > endInclusive) {
    return null;
  }

  let total = 0;
  let counted = 0;

  for (let eventId = range.start; eventId <= endInclusive; eventId += 1) {
    const detail = manager.eventDetails.find((event) => event.event === eventId);
    const history = detail?.entryHistory;
    const points = history?.points;

    if (points != null) {
      const transferHit = Number(history.event_transfers_cost) || 0;
      total += points - transferHit;
      counted += 1;
    }
  }

  return counted > 0 ? total : null;
}

function motmRowHasEntryId(row) {
  const raw = row?.entryId != null && row.entryId !== "" ? Number(row.entryId) : null;

  return raw != null && !Number.isNaN(raw);
}

function resolveMotmForSeason(motm, seasonKey) {
  if (motm?.seasons && typeof motm.seasons === "object") {
    const block = motm.seasons[seasonKey];

    if (!block) {
      return null;
    }

    return {
      season: seasonKey,
      divisionKey: motm.divisionKey,
      divisionName: motm.divisionName,
      winners: Array.isArray(block.winners) ? block.winners : [],
    };
  }

  if (motm?.season && seasonKey && motm.season !== seasonKey) {
    return null;
  }

  return motm;
}

function findMotmPeriodForCurrentGameweek(winners, currentGw) {
  if (!Number.isFinite(currentGw)) {
    return null;
  }

  for (const row of winners) {
    const range = parseGameweekRange(row.gameweeks);

    if (!range || currentGw < range.start || currentGw > range.end) {
      continue;
    }

    return {
      month: row.month,
      gameweeks: row.gameweeks,
      range,
      row,
    };
  }

  return null;
}

function formatChip(chip) {
  const key = normalizeManagerChipKey(chip);

  const chipLabels = {
    "3xc": "TC",
    bboost: "BB",
    freehit: "FH",
    wildcard: "WC",
  };

  if (chipLabels[key]) {
    return chipLabels[key];
  }

  return chip == null || chip === "" ? "-" : String(chip);
}

function normalizeManagerChipKey(chip) {
  if (chip == null || chip === "") {
    return "";
  }

  const raw = String(chip).trim().replace(/[\u200B-\u200D\uFEFF]/g, "");
  const lower = raw.toLowerCase();

  const aliases = {
    bench_boost: "bboost",
    benchboost: "bboost",
    triple_captain: "3xc",
    triplecaptain: "3xc",
  };

  return aliases[lower] ?? lower;
}

/** Suffix for CSS: manager-chart-chip-marker--{suffix} */
function managerChartChipKindClass(chip) {
  const key = normalizeManagerChipKey(chip);

  if (key === "3xc") {
    return "tc";
  }

  if (key === "bboost") {
    return "bb";
  }

  if (key === "freehit") {
    return "fh";
  }

  if (key === "wildcard") {
    return "wc";
  }

  return "other";
}

function managerChartChipAccent(chip) {
  const key = normalizeManagerChipKey(chip);

  const byChip = {
    "3xc": "#e11d48",
    bboost: "#4ade80",
    freehit: "#fb923c",
    wildcard: "#c4b5fd",
  };

  return byChip[key] ?? "#38bdf8";
}

function seasonFileUrl(entry) {
  const relative = String(entry?.path ?? "").replace(/^\.\//, "");

  return `./data/${relative}`;
}

async function loadDataManifest() {
  const response = await fetch(dataManifestUrl, { cache: "no-cache" });

  if (!response.ok) {
    throw new Error(`Could not fetch ${dataManifestUrl}: ${response.status} ${response.statusText}`);
  }

  const manifest = await response.json();
  const seasons = Array.isArray(manifest.seasons) ? manifest.seasons.filter((season) => season?.key) : [];

  return {
    currentSeason: manifest.currentSeason ?? seasons[0]?.key ?? null,
    seasons,
  };
}

function resolveSelectedSeasonKey(manifest, { allowQuery = true } = {}) {
  const requested = allowQuery ? new URLSearchParams(window.location.search).get("season") : null;

  if (requested && manifest.seasons.some((season) => season.key === requested)) {
    return requested;
  }

  if (manifest.currentSeason && manifest.seasons.some((season) => season.key === manifest.currentSeason)) {
    return manifest.currentSeason;
  }

  return manifest.seasons[0]?.key ?? null;
}

async function loadSeasonData(manifest, seasonKey) {
  const entry = manifest.seasons.find((season) => season.key === seasonKey);

  if (!entry) {
    throw new Error(`Season ${seasonKey} is not listed in the data manifest.`);
  }

  const url = seasonFileUrl(entry);
  const response = await fetch(url, { cache: "no-cache" });

  if (!response.ok) {
    throw new Error(`Could not fetch ${url}: ${response.status} ${response.statusText}`);
  }

  return response.json();
}

function setSeasonContext(manifest, selectedSeason, { identities = [], data = null } = {}) {
  seasonContext.currentSeason = manifest.currentSeason;
  seasonContext.selectedSeason = selectedSeason;
  seasonContext.seasons = manifest.seasons;
  seasonContext.identities = identities;
  seasonContext.data = data;
}

function normalizePersonName(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function identitySeasonEntryId(identity, seasonKey) {
  const raw = identity?.seasons?.[seasonKey]?.entryId;

  if (raw == null || raw === "") {
    return null;
  }

  const id = Number(raw);

  return Number.isFinite(id) && id > 0 ? id : null;
}

function findIdentityById(slug) {
  if (!slug) {
    return null;
  }

  return seasonContext.identities.find((person) => person.id === slug) ?? null;
}

function findIdentityByEntryId(entryId, seasonKey = null) {
  const id = Number(entryId);

  if (!Number.isFinite(id) || id <= 0) {
    return null;
  }

  return (
    seasonContext.identities.find((person) => {
      const seasons = person.seasons ?? {};

      if (seasonKey) {
        return identitySeasonEntryId(person, seasonKey) === id;
      }

      return Object.keys(seasons).some((key) => identitySeasonEntryId(person, key) === id);
    }) ?? null
  );
}

function findUniqueIdentityByName(playerName) {
  const needle = normalizePersonName(playerName);

  if (!needle) {
    return null;
  }

  const matches = seasonContext.identities.filter((person) => normalizePersonName(person.name) === needle);

  return matches.length === 1 ? matches[0] : null;
}

function findStandingByPlayerName(data, playerName) {
  const needle = normalizePersonName(playerName);

  if (!needle || !data) {
    return null;
  }

  const standings = [
    ...(data.rvfaLeague?.standings ?? []),
    ...(data.divisions ?? []).flatMap((division) => division.standings ?? []),
  ];
  const matches = [];
  const seen = new Set();

  for (const row of standings) {
    if (row?.entryId == null || seen.has(row.entryId)) {
      continue;
    }

    seen.add(row.entryId);

    if (normalizePersonName(row.playerName) === needle) {
      matches.push(row);
    }
  }

  return matches.length === 1 ? matches[0] : null;
}

function findIdentityForEntry(entryId) {
  const byId =
    findIdentityByEntryId(entryId, seasonContext.selectedSeason) ?? findIdentityByEntryId(entryId);

  if (byId || !seasonContext.data) {
    return byId;
  }

  return findUniqueIdentityByName(teamForEntry(seasonContext.data, entryId)?.playerName);
}

function resolveEntryIdForIdentity(identity, data, seasonKey) {
  const mapped = identitySeasonEntryId(identity, seasonKey);

  if (mapped != null) {
    return mapped;
  }

  const standing = findStandingByPlayerName(data, identity.name);

  return standing?.entryId ?? null;
}

function identitySeasonKeys(identity, manifest) {
  const keys = new Set();

  if (manifest.currentSeason) {
    keys.add(manifest.currentSeason);
  }

  for (const [key, season] of Object.entries(identity?.seasons ?? {})) {
    const id = Number(season?.entryId);

    if (Number.isFinite(id) && id > 0) {
      keys.add(key);
    }
  }

  return manifest.seasons.filter((season) => keys.has(season.key));
}

async function loadManagerIdentities() {
  try {
    const response = await fetch(managerIdentitiesUrl, { cache: "no-cache" });

    if (!response.ok) {
      return [];
    }

    const payload = await response.json();

    return Array.isArray(payload.managers) ? payload.managers.filter((person) => person?.id) : [];
  } catch {
    return [];
  }
}

function finishAppLoading() {
  document.body.classList.remove("is-app-loading");
}

function wireSeasonSelect(selectedSeason, { seasons = seasonContext.seasons } = {}) {
  const select = document.querySelector("#season-select");

  if (!select || !seasons.length) {
    return;
  }

  const next = select.cloneNode(false);
  select.replaceWith(next);

  next.innerHTML = seasons
    .map((season) => {
      const selected = season.key === selectedSeason ? " selected" : "";

      return `<option value="${escapeHtml(season.key)}"${selected}>${escapeHtml(season.name ?? season.key)}</option>`;
    })
    .join("");

  next.hidden = false;
  next.addEventListener("change", () => {
    const url = new URL(window.location.href);

    if (next.value === seasonContext.currentSeason) {
      url.searchParams.delete("season");
    } else {
      url.searchParams.set("season", next.value);
    }

    document.body.classList.add("is-app-loading");
    window.location.assign(`${url.pathname}${url.search}${url.hash}`);
  });
}

function managerUrl(entryId) {
  const params = new URLSearchParams();
  const identity = findIdentityForEntry(entryId);

  if (identity) {
    params.set("manager", identity.id);
  } else if (entryId) {
    params.set("id", String(entryId));
  }

  if (seasonContext.selectedSeason && seasonContext.selectedSeason !== seasonContext.currentSeason) {
    params.set("season", seasonContext.selectedSeason);
  }

  return `./manager.html?${params.toString()}`;
}

function eventUrl(entryId, eventId) {
  if (!entryId || !eventId) {
    return null;
  }

  return `https://fantasy.premierleague.com/entry/${entryId}/event/${eventId}`;
}

function teamLink(entryId, teamName) {
  const escapedName = escapeHtml(teamName ?? "Bye");
  if (!entryId) {
    return escapedName;
  }

  return `<a class="team-link" href="${managerUrl(entryId)}">${escapedName}</a>`;
}

function identityPageUrl(identity) {
  if (!identity?.id) {
    return null;
  }

  const params = new URLSearchParams();
  params.set("manager", identity.id);

  if (seasonContext.selectedSeason && seasonContext.selectedSeason !== seasonContext.currentSeason) {
    params.set("season", seasonContext.selectedSeason);
  }

  return `./manager.html?${params.toString()}`;
}

function identityLink(identity, label) {
  const text = escapeHtml(label ?? identity?.name ?? "—");
  const url = identityPageUrl(identity);

  if (!url) {
    return text;
  }

  return `<a class="team-link" href="${url}">${text}</a>`;
}

function historyWinnerCell(name, { emptyLabel = "—", pendingLabel = "TBD" } = {}) {
  if (name) {
    return escapeHtml(name);
  }

  const label = pendingLabel ?? emptyLabel;

  return `<span class="history-empty">${escapeHtml(label)}</span>`;
}

function renderRvaPlHistoryTable(seasons) {
  const rows = seasons
    .map(
      (row) => `
      <tr>
        <th scope="row">${escapeHtml(row.season)}</th>
        <td>${historyWinnerCell(row.league)}</td>
        <td>${historyWinnerCell(row.cup, { emptyLabel: "—", pendingLabel: null })}</td>
      </tr>`,
    )
    .join("");

  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Season</th>
            <th scope="col">League champion</th>
            <th scope="col">Cup winner</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function renderRvfaHistoryTable(seasons) {
  const rows = seasons
    .map(
      (row) => `
      <tr>
        <th scope="row">${escapeHtml(row.season)}</th>
        <td>${historyWinnerCell(row.premierLeague)}</td>
        <td>${historyWinnerCell(row.championship)}</td>
        <td>${historyWinnerCell(row.cups?.rvfa)}</td>
        <td>${historyWinnerCell(row.cups?.premierLeague)}</td>
        <td>${historyWinnerCell(row.cups?.championship)}</td>
      </tr>`,
    )
    .join("");

  return `
    <div class="table-wrap history-table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Season</th>
            <th scope="col">Premier League</th>
            <th scope="col">Championship</th>
            <th scope="col">RVFA Cup</th>
            <th scope="col">Premier League Cup</th>
            <th scope="col">Championship Cup</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function renderLeagueHistoryEra(era) {
  const table =
    era.key === "rva-pl" ? renderRvaPlHistoryTable(era.seasons) : renderRvfaHistoryTable(era.seasons);

  return `
    <section class="card history-era" aria-labelledby="history-era-${escapeHtml(era.key)}">
      <div class="section-heading">
        <h2 id="history-era-${escapeHtml(era.key)}">${escapeHtml(era.title)}</h2>
        ${era.description ? `<p>${escapeHtml(era.description)}</p>` : ""}
      </div>
      ${table}
    </section>`;
}

async function renderLeagueHistoryPage() {
  const container = document.querySelector("#history-eras");

  if (!container) {
    return;
  }

  const response = await fetch(leagueHistoryUrl, { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(`Could not fetch ${leagueHistoryUrl}: ${response.status} ${response.statusText}`);
  }

  const history = await response.json();
  const eras = history.eras ?? [];

  container.innerHTML = eras.map((era) => renderLeagueHistoryEra(era)).join("");
}

function eventLink(entryId, eventId) {
  const label = `GW${eventId}`;
  const url = eventUrl(entryId, eventId);

  if (!url) {
    return label;
  }

  return `<a class="team-link" href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
}

function abbreviateDivisionKey(key) {
  if (key === "premier-league") {
    return "Prem";
  }

  if (key === "championship") {
    return "Champ";
  }

  return key;
}

function abbreviateLeagueLabel(name) {
  const labels = {
    "Premier League": "Prem",
    Championship: "Champ",
    RVFA: "RVFA",
  };

  return labels[name] ?? name;
}

function teamNameFor(data, entryId) {
  const rvfaTeam = data.rvfaLeague?.standings?.find((standing) => standing.entryId === entryId);
  if (rvfaTeam) {
    return rvfaTeam.entryName;
  }

  for (const division of data.divisions) {
    const team = division.standings.find((standing) => standing.entryId === entryId);
    if (team) {
      return team.entryName;
    }
  }

  return `Entry ${entryId}`;
}

function setGeneratedAt(data) {
  const element = document.querySelector("#generated-at");
  if (element) {
    element.textContent = formatGeneratedAt(data.generatedAt);
  }
}

function renderMotmWinnersTable(leagueKey, data, motm) {
  const status = document.querySelector("#motm-status");
  const body = document.querySelector("#motm-standings");

  if (!status || !body) {
    return;
  }

  const winners = Array.isArray(motm.winners) ? motm.winners : [];
  const withEntry = winners.filter((row) => motmRowHasEntryId(row));
  const seasonPart = motm.season ? `${motm.season}` : "";
  const namePart = motm.divisionName ?? "";
  status.textContent = [seasonPart, namePart].filter(Boolean).join(" · ");

  if (withEntry.length === 0) {
    body.innerHTML =
      winners.length === 0
        ? '<tr><td colspan="5">No MOTM rows yet. Edit <code>docs/data/motm/' +
          escapeHtml(leagueKey) +
          ".json</code>.</td></tr>"
        : '<tr><td colspan="5" class="empty-state">No MOTM winners to show. Set <code>entryId</code> on each month you want listed.</td></tr>';
    return;
  }

  body.innerHTML = withEntry
    .map((row) => {
      const entryId = Number(row.entryId);
      const resolved = teamForEntry(data, entryId);
      const teamName = resolved?.entryName ?? row.team ?? "—";
      const managerName = resolved?.playerName ?? row.manager ?? "—";
      const teamCell = teamLink(entryId, teamName);
      const manager = data.managers.find((candidate) => candidate.id === entryId);
      const gwRange = parseGameweekRange(row.gameweeks);
      const monthPoints = sumPointsInGameweekRange(manager, gwRange);
      const pointsDisplay = monthPoints != null ? formatCount(monthPoints) : "—";

      return `
        <tr>
          <td>${escapeHtml(row.month ?? "—")}</td>
          <td>${escapeHtml(row.gameweeks ?? "—")}</td>
          <td>${teamCell}</td>
          <td>${escapeHtml(managerName)}</td>
          <td>${escapeHtml(pointsDisplay)}</td>
        </tr>
      `;
    })
    .join("");
}

function renderMotmLiveLeaders(league, data, motm) {
  const liveStatus = document.querySelector("#motm-live-status");
  const liveBody = document.querySelector("#motm-live-standings");

  if (!liveStatus || !liveBody) {
    return;
  }

  const winners = Array.isArray(motm.winners) ? motm.winners : [];
  const currentGw = Number(data.currentGameweek);

  if (!Number.isFinite(currentGw) || currentGw < 1) {
    liveStatus.textContent = "";
    liveBody.innerHTML =
      '<tr><td colspan="4" class="empty-state">Current gameweek is not available in the data file.</td></tr>';
    return;
  }

  const period = findMotmPeriodForCurrentGameweek(winners, currentGw);
  const liveSection = liveStatus.closest(".motm-live");

  if (!period) {
    if (liveSection) {
      liveSection.hidden = false;
    }

    liveStatus.textContent = "";
    liveBody.innerHTML = `<tr><td colspan="4" class="empty-state">No MOTM month in <code>docs/data/motm/</code> covers gameweek ${escapeHtml(String(currentGw))}.</td></tr>`;
    return;
  }

  if (motmRowHasEntryId(period.row)) {
    if (liveSection) {
      liveSection.hidden = true;
    }

    return;
  }

  if (liveSection) {
    liveSection.hidden = false;
  }

  liveStatus.textContent = [
    period.month,
    `Month GWs ${period.range.start}–${period.range.end}`,
    `Totals through GW\u00A0${currentGw}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const scored = league.standings.map((team) => {
    const manager = data.managers.find((candidate) => candidate.id === team.entryId);
    const pts = sumPointsInGameweekRange(manager, period.range, currentGw);

    return { team, pts };
  });

  scored.sort((rowA, rowB) => {
    const scoreA = rowA.pts ?? -1;
    const scoreB = rowB.pts ?? -1;

    if (scoreB !== scoreA) {
      return scoreB - scoreA;
    }

    return rowA.team.entryId - rowB.team.entryId;
  });

  const top = scored.slice(0, 3);

  liveBody.innerHTML = top
    .map((row, index) => {
      const ptsDisplay = row.pts != null ? formatCount(row.pts) : "—";

      return `
        <tr>
          <td>${index + 1}</td>
          <td>${teamLink(row.team.entryId, row.team.entryName)}</td>
          <td>${escapeHtml(row.team.playerName)}</td>
          <td>${escapeHtml(ptsDisplay)}</td>
        </tr>
      `;
    })
    .join("");
}

async function renderManagerOfTheMonth(leagueKey, league, data) {
  const status = document.querySelector("#motm-status");
  const body = document.querySelector("#motm-standings");
  const liveStatus = document.querySelector("#motm-live-status");
  const liveBody = document.querySelector("#motm-live-standings");

  if (!status || !body) {
    return;
  }

  const motmUrl = `./data/motm/${leagueKey}.json`;
  const errorRow = (message) =>
    `<tr><td colspan="5" class="empty-state">${escapeHtml(message)}</td></tr>`;
  const liveErrorRow = (message) =>
    `<tr><td colspan="4" class="empty-state">${escapeHtml(message)}</td></tr>`;

  try {
    const response = await fetch(motmUrl);
    if (!response.ok) {
      throw new Error(`No MOTM file (${response.status}). Add docs/data/motm/${leagueKey}.json`);
    }

    const motm = await response.json();
    const resolved = resolveMotmForSeason(motm, data.season);

    if (!resolved) {
      status.textContent = data.seasonName ?? data.season;
      body.innerHTML = '<tr><td colspan="5">No Manager of the Month results yet for this season.</td></tr>';

      if (liveStatus && liveBody) {
        liveStatus.textContent = "";
        liveBody.innerHTML = '<tr><td colspan="4" class="empty-state">Season has not started.</td></tr>';
      }

      return;
    }

    renderMotmWinnersTable(leagueKey, data, resolved);
    renderMotmLiveLeaders(league, data, resolved);
  } catch (error) {
    status.textContent = "";
    body.innerHTML = errorRow(error.message);
    if (liveStatus && liveBody) {
      liveStatus.textContent = "";
      liveBody.innerHTML = liveErrorRow(error.message);
    }
  }
}

function renderCombinedStandings(data) {
  const body = document.querySelector("#combined-standings");
  if (!body) {
    return;
  }

  if (data.combinedStandings.length === 0) {
    body.innerHTML = '<tr><td colspan="6">No standings yet for this season.</td></tr>';
    return;
  }

  body.innerHTML = data.combinedStandings
    .map((manager) => {
      const latest = latestGameweek(manager);
      return `
        <tr>
          <td>${formatCount(manager.rvfaRank)}</td>
          <td>${teamLink(manager.entryId, teamNameFor(data, manager.entryId))}</td>
          <td>${manager.divisions.map((division) => escapeHtml(abbreviateDivisionKey(division))).join(", ")}</td>
          <td>${formatCount(manager.totalPoints)}</td>
          <td>${formatGameweekPoints(latest)}</td>
          <td>${escapeHtml(formatChip(latest?.activeChip))}</td>
        </tr>
      `;
    })
    .join("");
}

const CUP_PRIZE_CAPTION = {
  overall: "Prize: $50 and a guaranteed Premier League spot next season",
  "premier-league": "Prize: $30",
  championship: "Prize: Guaranteed promotion",
};

const PREMIER_LEAGUE_STANDINGS_PRIZE_CAPTION =
  "Season prizes: $474 (1st), $237 (2nd), $79 (3rd). Top 7 earn Champions League qualification.";

const PREMIER_LEAGUE_STANDINGS_PRIZE_CAPTION_2025_26 =
  "Season prizes: $414 (1st), $207 (2nd), $69 (3rd)";

const CHAMPIONSHIP_STANDINGS_PRIZE_CAPTION = "Season prizes: $50 (1st), $30 (2nd)";

function cupWinnerEntry(match) {
  if (!match) {
    return null;
  }

  const winnerId = match.winner != null ? Number(match.winner) : null;

  if (winnerId != null && !Number.isNaN(winnerId)) {
    if (match.entry1?.entryId === winnerId) {
      return match.entry1;
    }

    if (match.entry2?.entryId === winnerId) {
      return match.entry2;
    }
  }

  const points1 = match.entry1?.points;
  const points2 = match.entry2?.points;

  if (points1 != null && points2 != null && points1 !== points2) {
    return points1 > points2 ? match.entry1 : match.entry2;
  }

  return null;
}

function cupMatchTeamCell(entry, cellClass, isWinner) {
  const winnerClass = isWinner ? " cup-td-winner" : "";
  const managerLine =
    isWinner && entry.playerName
      ? `<span class="cup-match-winner-manager">${escapeHtml(entry.playerName)}</span>`
      : "";
  const badge = isWinner ? '<span class="cup-match-winner-badge">Winner</span>' : "";

  return `<td class="${cellClass}${winnerClass}">${teamLink(entry.entryId, entry.entryName)}${managerLine}${badge}</td>`;
}

function cupMatchRowHtml(match, { includeLeagueName }) {
  const isFinal = /^final$/i.test(match.knockoutName ?? "");
  const winnerEntry = isFinal ? cupWinnerEntry(match) : null;
  const winnerId = winnerEntry?.entryId ?? null;
  const entry1IsWinner = winnerId != null && match.entry1.entryId === winnerId;
  const entry2IsWinner = winnerId != null && match.entry2.entryId === winnerId;

  return `
    <tr${isFinal && winnerId != null ? ' class="cup-final-row"' : ""}>
      ${
        includeLeagueName
          ? `<td class="cup-td-league">${escapeHtml(abbreviateLeagueLabel(match.leagueName))}</td>`
          : ""
      }
      <td class="cup-td-gw">${match.event != null ? formatCount(match.event) : "-"}</td>
      ${cupMatchTeamCell(match.entry1, "cup-td-t1", entry1IsWinner)}
      <td class="cup-td-score">${formatCount(match.entry1.points, "-")} – ${formatCount(match.entry2.points, "-")}</td>
      ${cupMatchTeamCell(match.entry2, "cup-td-t2", entry2IsWinner)}
    </tr>
  `;
}

function renderCup(cups, { includeLeagueName = false, prizeCaption = null } = {}) {
  const status = document.querySelector("#cup-status");
  const container = document.querySelector("#cup-matchups");
  if (!status || !container) {
    return;
  }

  const availableCups = cups.filter(({ cup }) => cup?.available);
  const matches = availableCups.flatMap(({ leagueName, cup }) =>
    cup.matches.map((match) => ({
      ...match,
      leagueName,
    })),
  );

  if (availableCups.length === 0) {
    status.textContent = "Cup endpoints unavailable";
    container.innerHTML = '<p class="empty-state">No cup data was returned by FPL.</p>';
    return;
  }

  status.textContent = includeLeagueName
    ? `${formatCount(matches.length)} matchups across ${formatCount(availableCups.length)} cups`
    : `${formatCount(matches.length)} matchups`;

  if (matches.length === 0) {
    container.innerHTML = '<p class="empty-state">No cup matchups yet.</p>';
    return;
  }

  const colCount = includeLeagueName ? 5 : 4;

  const theadCells = [
    includeLeagueName
      ? `<th class="cup-th-league"><span class="th-long">League</span><span class="th-short">Lg</span></th>`
      : "",
    `<th class="cup-th-gw">GW</th>`,
    `<th class="cup-th-t1"><span class="th-long">Team 1</span><span class="th-short">T1</span></th>`,
    `<th class="cup-th-score"><span class="th-long">Score</span><span class="th-short">Scr</span></th>`,
    `<th class="cup-th-t2"><span class="th-long">Team 2</span><span class="th-short">T2</span></th>`,
  ]
    .filter(Boolean)
    .join("");

  const bodyRows = availableCups.flatMap(({ leagueName, cup }) => {
    const cupMatches = (cup.matches ?? []).map((match) => ({
      ...match,
      leagueName,
    }));

    if (!cupMatches.length) {
      return [];
    }

    const rounds = groupMatchesByRound(cupMatches);
    const roundRows = rounds.flatMap(([roundName, roundMatches]) => {
      const titleRow = `
        <tr class="cup-round-label">
          <td colspan="${colCount}">
            <h3 class="cup-round-heading">${escapeHtml(roundName)}</h3>
          </td>
        </tr>`;

      const matchRows = roundMatches.map((match) => cupMatchRowHtml(match, { includeLeagueName }));

      return [titleRow, ...matchRows];
    });

    return roundRows;
  });

  const captionHtml = prizeCaption
    ? `<caption class="cup-prize-caption">${escapeHtml(prizeCaption)}</caption>`
    : "";

  container.innerHTML = `
        <div class="table-wrap cup-table-wrap">
          <table class="cup-matchups">
            ${captionHtml}
            <thead>
              <tr>
                ${theadCells}
              </tr>
            </thead>
            <tbody>
              ${bodyRows.join("")}
            </tbody>
          </table>
        </div>
      `;
}

function groupMatchesByRound(matches) {
  const groups = new Map();
  for (const match of matches) {
    const roundName = match.knockoutName ?? "Cup";
    if (!groups.has(roundName)) {
      groups.set(roundName, []);
    }

    groups.get(roundName).push(match);
  }

  return Array.from(groups.entries()).sort(([, firstMatches], [, secondMatches]) => {
    const firstEvent = Math.max(...firstMatches.map((match) => match.event ?? 0));
    const secondEvent = Math.max(...secondMatches.map((match) => match.event ?? 0));
    return secondEvent - firstEvent;
  });
}

function renderLeagueStandings(league, data) {
  const body = document.querySelector("#league-standings");
  const count = document.querySelector("#league-count");
  if (!body || !count) {
    return;
  }

  count.textContent = `${formatCount(league.standings.length)} teams`;

  if (!league.standings.length) {
    body.innerHTML = '<tr><td colspan="7">No standings yet for this season.</td></tr>';
    return;
  }

  body.innerHTML = league.standings
    .map((team) => {
      const manager = data.managers.find((candidate) => candidate.id === team.entryId);
      const latest = manager ? latestGameweek(manager) : null;

      return `
        <tr class="${standingsRowClass(league, team)}">
          <td>${formatCount(team.rank)}</td>
          <td>${teamLink(team.entryId, team.entryName)}</td>
          <td>${escapeHtml(team.playerName)}</td>
          <td>${formatCount(team.total)}</td>
          <td>${formatGameweekPoints(latest)}</td>
          <td>${escapeHtml(formatChip(latest?.activeChip))}</td>
          <td class="league-prev-col">${team.lastRank != null ? formatCount(team.lastRank) : "-"}</td>
        </tr>
      `;
    })
    .join("");

  const table = body.closest("table");
  if (table) {
    const captionSelector = "caption.standings-prize-caption";
    const existingCaption = table.querySelector(captionSelector);
    const prizeCaption = standingsPrizeCaption(league);

    if (prizeCaption) {
      const caption = existingCaption ?? document.createElement("caption");
      caption.className = "standings-prize-caption";
      caption.textContent = prizeCaption;

      if (!existingCaption) {
        table.insertBefore(caption, table.firstElementChild);
      }
    } else if (existingCaption) {
      existingCaption.remove();
    }
  }
}

function standingsPrizeCaption(league) {
  if (league.key === "premier-league") {
    return usesExpandedStandingsZones()
      ? PREMIER_LEAGUE_STANDINGS_PRIZE_CAPTION
      : PREMIER_LEAGUE_STANDINGS_PRIZE_CAPTION_2025_26;
  }

  if (league.key === "championship" && usesExpandedStandingsZones()) {
    return CHAMPIONSHIP_STANDINGS_PRIZE_CAPTION;
  }

  return null;
}

function usesExpandedStandingsZones() {
  const seasonKey = seasonContext.selectedSeason ?? seasonContext.currentSeason;
  return (seasonKey ?? "") >= "2026-27";
}

function standingsRowClass(league, team) {
  const rank = Number(team.rank);
  const expandedZones = usesExpandedStandingsZones();
  const tablePos = league.standings.indexOf(team) + 1;
  const tableSize = league.standings.length;

  if (league.key === "premier-league") {
    if (tablePos >= tableSize - 1) {
      return "zone-relegation";
    }

    if (tablePos === tableSize - 2) {
      return "zone-playoff";
    }

    if (expandedZones) {
      if (rank >= 1 && rank <= 7) {
        return "zone-qualify";
      }
    } else if (rank === 1) {
      return "zone-gold";
    } else if (rank === 2) {
      return "zone-silver";
    } else if (rank === 3) {
      return "zone-bronze";
    }
  }

  if (league.key === "championship") {
    if (expandedZones) {
      if (rank >= 1 && rank <= 2) {
        return "zone-qualify";
      }
    } else if (rank === 1) {
      return "zone-gold";
    } else if (rank === 2) {
      return "zone-silver";
    }

    if (expandedZones && rank >= 3 && rank <= 6) {
      return "zone-bronze";
    }
  }

  return "";
}

function teamForEntry(data, entryId) {
  const leagues = [data.rvfaLeague, ...data.divisions].filter(Boolean);

  for (const league of leagues) {
    const team = league.standings.find((standing) => standing.entryId === entryId);
    if (team) {
      return team;
    }
  }

  return null;
}

function divisionLabels(data, divisionKeys) {
  const divisionNames = new Map(data.divisions.map((division) => [division.key, division.name]));

  return divisionKeys.map((key) => divisionNames.get(key) ?? key);
}

const MAX_RVFA_FREE_TRANSFER_BANK = 5;

function applyRvfaWeekClose(openingBeforeWeek, transfersMade, xferChipKey) {
  if (xferChipKey === "wildcard") {
    return Math.min(MAX_RVFA_FREE_TRANSFER_BANK, openingBeforeWeek + 1);
  }

  if (xferChipKey === "freehit") {
    return Math.min(MAX_RVFA_FREE_TRANSFER_BANK, openingBeforeWeek);
  }

  const rolled = Math.max(0, openingBeforeWeek - transfersMade);

  return Math.min(MAX_RVFA_FREE_TRANSFER_BANK, rolled + 1);
}

/**
 * Invert {@link applyRvfaWeekClose} for a contiguous pair of gameweeks: given opening at
 * the start of GW (after phantoms), returns a consistent opening immediately before prevEv closed.
 *
 * Uses default cap semantics; skips when phantom weeks sit between prev and next.
 */
function inferredOpeningBeforePreviousWeek(prevEv, openingAtNextGwStart) {
  const nextOpen = Number(openingAtNextGwStart);

  if (!Number.isFinite(nextOpen)) {
    return null;
  }

  const h = prevEv.entryHistory ?? {};
  const transfersMade = Number(h.event_transfers) || 0;
  const chipKey = normalizeManagerChipKey(prevEv.activeChip);

  if (chipKey === "freehit") {
    for (let prevOpening = 0; prevOpening <= MAX_RVFA_FREE_TRANSFER_BANK; prevOpening += 1) {
      if (applyRvfaWeekClose(prevOpening, transfersMade, "freehit") === nextOpen) {
        return prevOpening;
      }
    }

    return null;
  }

  if (chipKey === "wildcard") {
    for (let prevOpening = 0; prevOpening <= MAX_RVFA_FREE_TRANSFER_BANK; prevOpening += 1) {
      if (applyRvfaWeekClose(prevOpening, transfersMade, "wildcard") === nextOpen) {
        return prevOpening;
      }
    }

    return null;
  }

  /* Normal week: openingNext = min(CAP, max(0, openingPrev - T) + 1) */
  let inner = nextOpen - 1;

  if (inner > MAX_RVFA_FREE_TRANSFER_BANK - 1) {
    return null;
  }

  inner = Math.max(0, inner);

  const prevOpening = transfersMade + inner;

  if (prevOpening > MAX_RVFA_FREE_TRANSFER_BANK || prevOpening < 0) {
    return null;
  }

  /* Verify inversion (drops ambiguous cap-bound edges) */
  const check = applyRvfaWeekClose(prevOpening, transfersMade, "");

  if (check !== nextOpen) {
    return null;
  }

  return prevOpening;
}

/**
 * Opening free-transfer bank at the start of each gameweek (before that week's moves).
 * Rules follow RVFA: bank is 0 before GW1 in the simulated sequence; accumulates +1 per
 * gameweek (cap 5); Free Hit skips that week's +1 while Wildcard still receives it;
 * wildcard/free-hit weeks do not spend the bank when counting moves.
 *
 * When Fantasy's recorded transfer hit contradicts this model — e.g. after blank weeks,
 * doubles, chip interactions — openings are snapped to `transfers − (hit points / 4)` for
 * normal weeks, then propagated backward across consecutive gameweeks so earlier rows agree.
 *
 * Weeks missing from {@link manager.eventDetails} are assumed to be ordinary zero-transfer weeks.
 */
function rvfaOpeningFreeTransfersByGameweek(manager) {
  const details = [...(manager?.eventDetails ?? [])].sort((a, b) => Number(a.event) - Number(b.event));

  /** @type {Map<number, number>} */
  const map = new Map();

  if (!details.length) {
    return map;
  }

  const applyNormalClose = (opening, transfersMade) => {
    const rolled = Math.max(0, opening - transfersMade);

    return Math.min(MAX_RVFA_FREE_TRANSFER_BANK, rolled + 1);
  };

  let opening = 0;
  let prevGw = 0;

  for (const ev of details) {
    const gw = Number(ev.event);

    if (!Number.isFinite(gw)) {
      continue;
    }

    for (let phantom = prevGw + 1; phantom < gw; phantom += 1) {
      opening = applyNormalClose(opening, 0);
    }

    const h = ev.entryHistory ?? {};
    const transfersMade = Number(h.event_transfers) || 0;
    const costPts = Number(h.event_transfers_cost) || 0;
    const chipKey = normalizeManagerChipKey(ev.activeChip);
    const xferChip = chipKey === "wildcard" || chipKey === "freehit";

    if (!xferChip && costPts > 0 && costPts % 4 === 0) {
      const snapped = transfersMade - costPts / 4;

      if (Number.isFinite(snapped)) {
        opening = Math.max(0, Math.min(MAX_RVFA_FREE_TRANSFER_BANK, snapped));
      }
    }

    map.set(gw, opening);

    if (xferChip) {
      const increment = chipKey === "freehit" ? 0 : 1;

      opening = Math.min(MAX_RVFA_FREE_TRANSFER_BANK, opening + increment);
    } else {
      opening = applyNormalClose(opening, transfersMade);
    }

    prevGw = gw;
  }

  for (let ei = details.length - 1; ei >= 0; ei -= 1) {
    const ev = details[ei];
    const gw = Number(ev.event);
    const h = ev.entryHistory ?? {};
    const costPts = Number(h.event_transfers_cost) || 0;
    const chipKey = normalizeManagerChipKey(ev.activeChip);
    const xferChip = chipKey === "wildcard" || chipKey === "freehit";

    if (xferChip || costPts <= 0 || costPts % 4 !== 0) {
      continue;
    }

    let oNext = map.get(gw);

    if (!Number.isFinite(Number(oNext))) {
      continue;
    }

    /** Cap how far a hit-gameweek anchor propagates (avoids overwriting distant rows). */
    let backSteps = 0;

    for (let pj = ei - 1; pj >= 0; pj -= 1) {
      if (backSteps >= 32) {
        break;
      }

      const prevEv = details[pj];
      const gwP = Number(prevEv.event);
      const gwN = Number(details[pj + 1].event);

      if (!Number.isFinite(gwP) || !Number.isFinite(gwN) || gwN !== gwP + 1) {
        break;
      }

      const inferred = inferredOpeningBeforePreviousWeek(prevEv, oNext);

      if (inferred == null) {
        break;
      }

      map.set(gwP, inferred);
      oNext = inferred;
      backSteps += 1;
    }
  }

  return map;
}

function transfersForGameweek(manager, eventId) {
  const id = Number(eventId);
  const list = manager?.transfers ?? [];

  return list
    .filter((t) => Number(t.event) === id)
    .sort((a, b) => String(a.time ?? "").localeCompare(String(b.time ?? "")));
}

function formatTransferPlayerLabel(lookup, elementId) {
  if (elementId == null || elementId === "") {
    return "—";
  }

  const key = String(elementId);
  const row = lookup?.[key];

  if (!row?.webName) {
    return `Player #${formatCount(elementId)}`;
  }

  const team = row.teamShort ? ` (${row.teamShort})` : "";

  return `${row.webName}${team}`;
}

function renderGameweekTransfersDetail(manager, data, eventId) {
  const transfers = transfersForGameweek(manager, eventId);

  if (!transfers.length) {
    return '<p class="manager-transfer-empty">No transfer breakdown for this gameweek.</p>';
  }

  const items = transfers
    .map((t) => {
      const outLabel = formatTransferPlayerLabel(data.playerLookup, t.elementOut);
      const inLabel = formatTransferPlayerLabel(data.playerLookup, t.elementIn);

      return `<li class="manager-transfer-item"><span class="manager-transfer-out">${escapeHtml(outLabel)}</span> → <span class="manager-transfer-in">${escapeHtml(inLabel)}</span></li>`;
    })
    .join("");

  return `<ul class="manager-transfer-list">${items}</ul>`;
}

function wireManagerGameweekTransferRows(tbody) {
  if (!tbody) {
    return;
  }

  tbody.addEventListener("click", (event) => {
    const btn = event.target.closest(".gw-transfer-expand");

    if (!btn || !tbody.contains(btn)) {
      return;
    }

    event.preventDefault();
    const gw = btn.getAttribute("data-gw-expand");

    if (gw == null) {
      return;
    }

    const expanded = btn.getAttribute("aria-expanded") === "true";
    const next = !expanded;

    btn.setAttribute("aria-expanded", String(next));
    btn.textContent = next ? "\u25BE" : "\u25B8";

    const detailRow = tbody.querySelector(`tr.manager-gw-transfers-row[data-gw-transfers="${gw}"]`);

    if (detailRow) {
      detailRow.hidden = !next;
    }
  });
}

const MANAGER_CHART_COLORS = {
  overall: "#38bdf8",
  gwRank: "#4ade80",
  points: "#fb923c",
  bench: "#f472b6",
};

const LEAGUE_SEASON_CHART_PALETTE = [
  "#38bdf8",
  "#4ade80",
  "#fb923c",
  "#f472b6",
  "#a78bfa",
  "#facc15",
  "#2dd4bf",
  "#f87171",
  "#60a5fa",
  "#c084fc",
  "#e879f9",
  "#22d3ee",
  "#fbbf24",
  "#34d399",
  "#818cf8",
  "#fb7185",
];

/** Last gameweek before mid-season promotion/relegation (inclusive of old division). */
const MID_SEASON_DIVISION_SPLIT_GW = 19;

/** First gameweek after swap; managers appear in their new division from here. */
const MID_SEASON_DIVISION_FROM_GW = 20;

/**
 * 2025/26: promoted Championship → Premier after GW19.
 * Confirm Shea's FPL entry id if this is not Seamus Magee (5873477).
 */
const MID_SEASON_PROMOTED_TO_PREMIER_IDS = new Set([6897611, 5873477]);

/** Relegated Premier → Championship after GW19. */
const MID_SEASON_RELEGATED_TO_CHAMPIONSHIP_IDS = new Set([1236448, 2428910]);

function midSeasonDivisionSwapActive(data) {
  return data?.season === "2025-26";
}

function divisionStandingsRow(data, entryId) {
  for (const division of data.divisions ?? []) {
    const row = division.standings?.find((t) => t.entryId === entryId);
    if (row) {
      return row;
    }
  }

  return null;
}

function divisionChartEntryOrder(leagueKey, data, swap) {
  const league = data.divisions?.find((d) => d.key === leagueKey);
  const base = league?.standings?.map((t) => t.entryId) ?? [];

  if (!swap || !midSeasonDivisionSwapActive(data)) {
    return base;
  }

  const extra =
    leagueKey === "premier-league"
      ? [...MID_SEASON_RELEGATED_TO_CHAMPIONSHIP_IDS].filter((id) => !base.includes(id))
      : [...MID_SEASON_PROMOTED_TO_PREMIER_IDS].filter((id) => !base.includes(id));

  return [...base, ...extra.sort((a, b) => a - b)];
}

function divisionCohortEntryIds(leagueKey, gw, data, swap) {
  const pl = data.divisions?.find((d) => d.key === "premier-league");
  const ch = data.divisions?.find((d) => d.key === "championship");
  const league = leagueKey === "premier-league" ? pl : ch;
  const base = league?.standings?.map((t) => t.entryId) ?? [];

  if (!swap || !midSeasonDivisionSwapActive(data) || !pl?.standings?.length || !ch?.standings?.length) {
    return base;
  }

  const plIds = pl.standings.map((t) => t.entryId);
  const chIds = ch.standings.map((t) => t.entryId);

  if (leagueKey === "premier-league") {
    if (gw <= MID_SEASON_DIVISION_SPLIT_GW) {
      return [...plIds.filter((id) => !MID_SEASON_PROMOTED_TO_PREMIER_IDS.has(id)), ...MID_SEASON_RELEGATED_TO_CHAMPIONSHIP_IDS];
    }

    return [...plIds];
  }

  if (gw <= MID_SEASON_DIVISION_SPLIT_GW) {
    return [...chIds.filter((id) => !MID_SEASON_RELEGATED_TO_CHAMPIONSHIP_IDS.has(id)), ...MID_SEASON_PROMOTED_TO_PREMIER_IDS];
  }

  return [...chIds];
}

function attachMidSeasonDivisionMarkers(series, leagueKey, gws, swapActive) {
  if (!swapActive) {
    for (const s of series) {
      s.markers = [];
    }

    return;
  }

  for (const s of series) {
    s.markers = [];

    if (MID_SEASON_PROMOTED_TO_PREMIER_IDS.has(s.entryId)) {
      if (leagueKey === "championship") {
        for (let i = gws.length - 1; i >= 0; i -= 1) {
          if (gws[i] <= MID_SEASON_DIVISION_SPLIT_GW && s.ranks[i] != null) {
            s.markers.push({ gw: gws[i], label: "P" });
            break;
          }
        }
      } else {
        for (let i = 0; i < gws.length; i += 1) {
          if (gws[i] >= MID_SEASON_DIVISION_FROM_GW && s.ranks[i] != null) {
            s.markers.push({ gw: gws[i], label: "P" });
            break;
          }
        }
      }
    } else if (MID_SEASON_RELEGATED_TO_CHAMPIONSHIP_IDS.has(s.entryId)) {
      if (leagueKey === "premier-league") {
        for (let i = gws.length - 1; i >= 0; i -= 1) {
          if (gws[i] <= MID_SEASON_DIVISION_SPLIT_GW && s.ranks[i] != null) {
            s.markers.push({ gw: gws[i], label: "R" });
            break;
          }
        }
      } else {
        for (let i = 0; i < gws.length; i += 1) {
          if (gws[i] >= MID_SEASON_DIVISION_FROM_GW && s.ranks[i] != null) {
            s.markers.push({ gw: gws[i], label: "R" });
            break;
          }
        }
      }
    }
  }
}

function buildManagerGameweekRows(manager) {
  if (!manager?.eventDetails?.length) {
    return [];
  }

  return [...manager.eventDetails]
    .map((ev) => {
      const h = ev.entryHistory ?? {};

      return {
        gw: ev.event,
        overallRank: h.overall_rank,
        gwRank: h.rank,
        points: h.points,
        bench: h.points_on_bench,
        totalPoints: h.total_points,
        value: h.value,
        transfers: h.event_transfers,
        chip: ev.activeChip,
      };
    })
    .filter((r) => r.gw != null)
    .sort((a, b) => a.gw - b.gw);
}

function buildDivisionSeasonSeries(league, data) {
  const bounds = divisionChartGameweekBounds(league, data);
  if (!bounds) {
    return null;
  }

  const gws = [];

  for (let g = bounds.minGw; g <= bounds.maxGw; g += 1) {
    gws.push(g);
  }

  if (!gws.length) {
    return null;
  }

  const swapActive = midSeasonDivisionSwapActive(data);
  const entryOrder = divisionChartEntryOrder(league.key, data, swapActive);
  const managersById = new Map(data.managers.map((m) => [m.id, m]));

  const series = entryOrder.map((entryId, idx) => {
    const row = divisionStandingsRow(data, entryId);

    return {
      entryId,
      label: row?.entryName ?? `Team ${entryId}`,
      color: LEAGUE_SEASON_CHART_PALETTE[idx % LEAGUE_SEASON_CHART_PALETTE.length],
      ranks: [],
      points: [],
      gaps: [],
      markers: [],
    };
  });

  for (const gw of gws) {
    const cohort = divisionCohortEntryIds(league.key, gw, data, swapActive);
    const cohortSet = new Set(cohort);
    const totals = cohort.map((oid) => {
      const om = managersById.get(oid);

      return { oid, tp: om ? totalPointsAtGameweek(om, gw) : null };
    });

    for (const s of series) {
      if (!cohortSet.has(s.entryId)) {
        s.ranks.push(null);
        s.points.push(null);

        continue;
      }

      const tp = managersById.get(s.entryId) ? totalPointsAtGameweek(managersById.get(s.entryId), gw) : null;

      if (tp == null) {
        s.ranks.push(null);
        s.points.push(null);

        continue;
      }

      let better = 0;

      for (const { tp: other } of totals) {
        if (other != null && other > tp) {
          better += 1;
        }
      }

      s.ranks.push(better + 1);
      s.points.push(tp);
    }

    let leaderPoints = null;

    for (const s of series) {
      const tp = s.points.at(-1);

      if (tp != null && (leaderPoints == null || tp > leaderPoints)) {
        leaderPoints = tp;
      }
    }

    for (const s of series) {
      const tp = s.points.at(-1);

      s.gaps.push(tp == null || leaderPoints == null ? null : leaderPoints - tp);
    }
  }

  const rankScaleMax = league.standings?.length ?? 0;
  let gapScaleMax = 0;

  for (const s of series) {
    for (const gap of s.gaps) {
      if (gap != null && gap > gapScaleMax) {
        gapScaleMax = gap;
      }
    }
  }

  attachMidSeasonDivisionMarkers(series, league.key, gws, swapActive);

  return { gws, series, rankScaleMax, gapScaleMax };
}

function niceGapStep(rough) {
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(rough, Number.EPSILON)));
  const residual = rough / magnitude;
  let nice = 10;

  if (residual <= 1) {
    nice = 1;
  } else if (residual <= 2) {
    nice = 2;
  } else if (residual <= 5) {
    nice = 5;
  }

  return Math.max(1, nice * magnitude);
}

function pointsGapAxis(maxGap) {
  const gap = Math.max(0, Math.round(Number(maxGap) || 0));

  if (gap <= 0) {
    return { scaleMax: 0, ticks: [0] };
  }

  const padded = gap * 1.12;
  let step = niceGapStep(padded / 6);
  let scaleMax = Math.ceil((padded - 1e-9) / step) * step;

  while (scaleMax / step > 8) {
    step = niceGapStep(step * 2);
    scaleMax = Math.ceil((padded - 1e-9) / step) * step;
  }

  if (scaleMax - gap < Math.max(1, step * 0.2)) {
    scaleMax += step;
  }

  const ticks = [];

  for (let value = 0; value <= scaleMax + step * 0.001; value += step) {
    ticks.push(Math.round(value));
  }

  return { scaleMax, ticks };
}

function normalizeToUnitInterval(values, invert) {
  const finite = values.filter((v) => v != null && Number.isFinite(Number(v)));

  if (!finite.length) {
    return values.map(() => null);
  }

  let min = Math.min(...finite.map(Number));
  let max = Math.max(...finite.map(Number));

  if (min === max) {
    return values.map((v) => (v != null && Number.isFinite(Number(v)) ? 0.5 : null));
  }

  return values.map((v) => {
    if (v == null || !Number.isFinite(Number(v))) {
      return null;
    }

    const n = Number(v);
    let t = (n - min) / (max - min);

    if (invert) {
      t = 1 - t;
    }

    return t;
  });
}

function linePathLeagueSeries(gws, norms, xAt, yAt) {
  const parts = [];
  let penUp = true;

  for (let i = 0; i < gws.length; i += 1) {
    const t = norms[i];

    if (t == null || !Number.isFinite(Number(t))) {
      penUp = true;
      continue;
    }

    const x = xAt(gws[i]);
    const y = yAt(t);

    if (y == null) {
      penUp = true;
      continue;
    }

    const cmd = penUp ? "M" : "L";
    parts.push(`${cmd}${x.toFixed(1)} ${y.toFixed(1)}`);
    penUp = false;
  }

  return parts.join(" ");
}

function leagueChartSeriesPaths(series, gws, valuesFor, toT, xAt, yAt, strokeW) {
  return series
    .map((s) => {
      const norms = valuesFor(s).map((value) => (value == null ? null : toT(value)));
      const d = linePathLeagueSeries(gws, norms, xAt, yAt);

      if (!d) {
        return "";
      }

      return `<path class="league-chart-line" data-entry-id="${escapeHtml(String(s.entryId))}" d="${d}" fill="none" stroke="${escapeHtml(s.color)}" stroke-width="${strokeW}" stroke-linejoin="round" stroke-linecap="round"/>`;
    })
    .join("");
}

function leagueChartSwapMarkers(series, gws, valuesFor, toT, xAt, yAt, swapTip) {
  return series
    .flatMap((s) =>
      (s.markers ?? []).map((m) => {
        const gi = gws.indexOf(m.gw);

        if (gi < 0) {
          return "";
        }

        const value = valuesFor(s)[gi];

        if (value == null) {
          return "";
        }

        const t = toT(value);

        if (t == null) {
          return "";
        }

        const cx = xAt(m.gw);
        const cy = yAt(t);
        const accent = m.label === "P" ? "#4ade80" : "#f87171";
        const tip = swapTip[m.label] ?? "";

        return `<g class="league-chart-swap-marker" data-entry-id="${escapeHtml(String(s.entryId))}">
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="10" fill="#0f172a" stroke="${accent}" stroke-width="2"/>
        <text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="${accent}" font-size="10" font-weight="800" font-family="system-ui,-apple-system,BlinkMacSystemFont,sans-serif">${escapeHtml(m.label)}</text>
        <title>${escapeHtml(tip)}</title>
      </g>`;
      }),
    )
    .join("");
}

function applyLeagueChartSeriesToggle(section, toggle) {
  const id = toggle.dataset.entryId;

  if (!id) {
    return;
  }

  const checked = toggle.checked;
  const vis = checked ? "visible" : "hidden";

  for (const box of section.querySelectorAll(`.league-chart-series-toggle[data-entry-id="${CSS.escape(id)}"]`)) {
    box.checked = checked;
  }

  for (const svg of section.querySelectorAll(".league-season-chart-svg")) {
    for (const el of svg.querySelectorAll(`[data-entry-id="${id}"]`)) {
      el.setAttribute("visibility", vis);
    }
  }

  for (const item of section.querySelectorAll(`.manager-chart-legend-item[data-entry-id="${CSS.escape(id)}"]`)) {
    item.classList.toggle("is-off", !checked);
  }
}

function wireLeagueChartLegend(section, onToggle) {
  const toggles = [...section.querySelectorAll(".league-chart-series-toggle")];

  const onChange = (event) => {
    applyLeagueChartSeriesToggle(section, event.target);
    onToggle?.();
  };

  for (const toggle of toggles) {
    toggle.addEventListener("change", onChange);
    applyLeagueChartSeriesToggle(section, toggle);
  }

  return () => {
    for (const toggle of toggles) {
      toggle.removeEventListener("change", onChange);
    }
  };
}

function renderLeagueSeasonCharts(league, data) {
  const section = document.querySelector("#league-season-charts");
  const legendLists = [...(section?.querySelectorAll(".league-chart-side-legend") ?? [])];
  const rankSvg = document.querySelector("#league-rank-chart-svg");
  const gapSvg = document.querySelector("#league-gap-chart-svg");
  const tooltip = document.querySelector("#league-chart-tooltip");

  if (!section || !legendLists.length || !rankSvg || !tooltip) {
    return;
  }

  if (section._leagueChartTeardown) {
    section._leagueChartTeardown();
    section._leagueChartTeardown = null;
  }

  const model = buildDivisionSeasonSeries(league, data);

  if (!model?.gws?.length || !model.series.length) {
    section.hidden = true;

    return;
  }

  const { gws, series, rankScaleMax } = model;
  const W = 800;
  const H = 480;
  const pad = { l: 56, r: 26, t: 14, b: 52 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const yAt = (t) => (t == null ? null : pad.t + (1 - t) * plotH);
  const rankToT = (rank) => {
    if (rank == null || rankScaleMax <= 1) {
      return null;
    }

    return (rankScaleMax - rank) / Math.max(1, rankScaleMax - 1);
  };
  const strokeW = rankScaleMax > 12 ? 1.55 : 2.1;
  const chartSvgs = [rankSvg, gapSvg].filter(Boolean);
  let viewStart = 0;
  let viewEnd = gws.length - 1;
  let viewGws = gws;
  let xAt = (gw) => pad.l + ((Number(gw) - gws[0]) / Math.max(1, gws.at(-1) - gws[0])) * plotW;
  let crosshairs = [];

  const legendHtml = series
    .map(
      (s) => `
      <li class="manager-chart-legend-item" data-entry-id="${escapeHtml(String(s.entryId))}">
        <label class="manager-chart-legend-label">
          <input type="checkbox" class="league-chart-series-toggle manager-chart-series-toggle" checked data-entry-id="${escapeHtml(String(s.entryId))}" />
          <span class="manager-chart-swatch" style="background:${escapeHtml(s.color)}" aria-hidden="true"></span>
          <span class="league-chart-team-name" title="${escapeHtml(s.label)}">${escapeHtml(s.label)}</span>
        </label>
      </li>`,
    )
    .join("");

  for (const list of legendLists) {
    list.innerHTML = legendHtml;
  }

  let rankYTicks = "";

  if (rankScaleMax > 1) {
    const sampleRanks = Array.from(
      new Set([1, rankScaleMax, Math.ceil(rankScaleMax / 2)].filter((r) => r >= 1 && r <= rankScaleMax)),
    ).sort((a, b) => a - b);

    rankYTicks = sampleRanks
      .map((r) => {
        const t = rankToT(r);
        const y = yAt(t);

        if (y == null) {
          return "";
        }

        return `<text x="${pad.l - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="11">${r}</text>`;
      })
      .join("");
  }

  const swapTip =
    league.key === "premier-league"
      ? {
          P: "Promoted from Championship after GW19",
          R: "Relegated to Championship after GW19",
        }
      : {
          P: "Promoted to Premier League after GW19",
          R: "Relegated from Premier League after GW19",
        };

  const paint = () => {
    viewGws = gws.slice(viewStart, viewEnd + 1);
    const gwMin = viewGws[0];
    const gwMax = viewGws.at(-1);
    const gwSpan = Math.max(1, gwMax - gwMin);
    xAt = (gw) => pad.l + ((gw - gwMin) / gwSpan) * plotW;

    const viewSeries = series.map((s) => ({
      ...s,
      ranks: s.ranks.slice(viewStart, viewEnd + 1),
      gaps: s.gaps.slice(viewStart, viewEnd + 1),
      markers: (s.markers ?? []).filter((marker) => marker.gw >= gwMin && marker.gw <= gwMax),
    }));

    const selectedIds = new Set(
      [...section.querySelectorAll(".league-chart-series-toggle:checked")]
        .map((toggle) => toggle.dataset.entryId)
        .filter(Boolean),
    );
    let viewGapMax = 0;

    for (let i = viewStart; i <= viewEnd; i += 1) {
      for (const s of series) {
        if (!selectedIds.has(String(s.entryId))) {
          continue;
        }

        const gap = s.gaps[i];

        if (gap != null && gap > viewGapMax) {
          viewGapMax = gap;
        }
      }
    }

    const gapAxis = pointsGapAxis(viewGapMax);
    const gapToT = (gap) => {
      if (gap == null || !Number.isFinite(Number(gap))) {
        return null;
      }

      if (gapAxis.scaleMax <= 0) {
        return 1;
      }

      return (gapAxis.scaleMax - Number(gap)) / gapAxis.scaleMax;
    };

    const xTicks = [];
    const tickStep = gwSpan > 18 ? 2 : 1;

    for (let g = gwMin; g <= gwMax; g += tickStep) {
      xTicks.push(
        `<text x="${xAt(g).toFixed(1)}" y="${H - 24}" text-anchor="middle" fill="#64748b" font-size="11">${g}</text>`,
      );
    }

    const gapYTicks = gapAxis.ticks
      .map((gap) => {
        const y = yAt(gapToT(gap));

        if (y == null) {
          return "";
        }

        const yPos = y.toFixed(1);

        return `<line class="league-chart-gridline" x1="${pad.l}" y1="${yPos}" x2="${(pad.l + plotW).toFixed(1)}" y2="${yPos}"/>
        <text x="${pad.l - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="11">${formatCount(gap)}</text>`;
      })
      .join("");

    const xTickMarkup = xTicks.join("");
    const chartFrame = (yTicks, lines, markers) => `
    <rect class="league-chart-brush" x="${pad.l}" y="${pad.t}" width="0" height="${plotH}" rx="2" opacity="0" pointer-events="none"/>
    <line class="league-chart-crosshair" x1="0" y1="${pad.t}" x2="0" y2="${pad.t + plotH}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="4 4" opacity="0" pointer-events="none"/>
    ${yTicks}
    ${lines}
    ${xTickMarkup}
    ${markers}
  `;

    const paintChart = (svg, ariaLabel, yTicks, lines, markers) => {
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", ariaLabel);
      svg.classList.remove("is-brushing");
      svg.innerHTML = chartFrame(yTicks, lines, markers);
    };

    paintChart(
      rankSvg,
      "Line chart of league position history by gameweek for each manager in this division. Drag to focus on a gameweek range.",
      rankYTicks,
      leagueChartSeriesPaths(viewSeries, viewGws, (s) => s.ranks, rankToT, xAt, yAt, strokeW),
      leagueChartSwapMarkers(viewSeries, viewGws, (s) => s.ranks, rankToT, xAt, yAt, swapTip),
    );

    if (gapSvg) {
      paintChart(
        gapSvg,
        "Line chart of points behind the division leader by gameweek for each manager in this division. Drag to focus on a gameweek range.",
        gapYTicks,
        leagueChartSeriesPaths(viewSeries, viewGws, (s) => s.gaps, gapToT, xAt, yAt, strokeW),
        leagueChartSwapMarkers(viewSeries, viewGws, (s) => s.gaps, gapToT, xAt, yAt, swapTip),
      );
    }

    for (const toggle of section.querySelectorAll(".league-chart-series-toggle")) {
      applyLeagueChartSeriesToggle(section, toggle);
    }

    crosshairs = chartSvgs.map((svg) => svg.querySelector(".league-chart-crosshair")).filter(Boolean);

    const resetBtn = section.querySelector(".league-chart-reset-range");

    if (resetBtn) {
      const filtered = viewStart > 0 || viewEnd < gws.length - 1;
      resetBtn.hidden = !filtered;
      resetBtn.textContent = filtered ? `GW ${gws[viewStart]}\u2013${gws[viewEnd]} \u00b7 Reset` : "Reset range";
    }
  };

  const nearestIndex = (clientX, rect) => {
    const scaleX = rect.width / W;
    const padLPx = pad.l * scaleX;
    const plotWPx = plotW * scaleX;
    const x = clientX - rect.left;
    const ratio = plotWPx > 0 ? Math.min(1, Math.max(0, Number.isFinite(x) ? (x - padLPx) / plotWPx : 0)) : 0;
    const idx = Math.round(ratio * Math.max(0, viewGws.length - 1));

    return Math.min(Math.max(0, idx), viewGws.length - 1);
  };

  const visibleEntryIds = () =>
    new Set(
      [...section.querySelectorAll(".league-chart-series-toggle:checked")]
        .map((t) => t.dataset.entryId)
        .filter(Boolean),
    );

  const placeTooltip = (clientX, clientY) => {
    tooltip.hidden = false;
    tooltip.style.position = "fixed";
    const tw = tooltip.offsetWidth;
    const th = tooltip.offsetHeight;
    const offset = 14;
    const margin = 10;
    let left = clientX + offset;
    let top = clientY + offset;

    if (left + tw > window.innerWidth - margin) {
      left = clientX - tw - offset;
    }

    if (top + th > window.innerHeight - margin) {
      top = clientY - th - offset;
    }

    left = Math.max(margin, Math.min(left, window.innerWidth - tw - margin));
    top = Math.max(margin, Math.min(top, window.innerHeight - th - margin));

    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  };

  const showTooltip = (localIdx, clientX, clientY) => {
    const idx = viewStart + localIdx;
    const gwVal = gws[idx];

    const x = xAt(gwVal).toFixed(1);

    for (const cross of crosshairs) {
      cross.setAttribute("opacity", "0.55");
      cross.setAttribute("x1", x);
      cross.setAttribute("x2", x);
    }

    const allowed = visibleEntryIds();
    const rows = series
      .filter((s) => allowed.has(String(s.entryId)))
      .map((s) => ({
        label: s.label,
        entryId: s.entryId,
        rank: s.ranks[idx],
        pts: s.points[idx],
        gap: s.gaps[idx],
      }))
      .filter((row) => row.rank != null || row.pts != null || row.gap != null)
      .sort((a, b) => {
        const ar = a.rank ?? 9999;
        const br = b.rank ?? 9999;

        if (ar !== br) {
          return ar - br;
        }

        const ap = a.pts ?? -1;
        const bp = b.pts ?? -1;

        return bp - ap;
      });

    const dl =
      rows.length === 0
        ? '<div class="league-chart-tooltip-empty">No data for this gameweek.</div>'
        : `<dl class="manager-chart-tooltip-dl league-chart-tooltip-dl">${rows
            .map((row) => {
              const r = row.rank != null ? formatCount(row.rank) : "—";
              const p = row.pts != null ? formatCount(row.pts) : "—";
              const behind = row.gap != null ? `${formatCount(row.gap)} behind` : "—";

              return `<div><dt>${teamLink(row.entryId, row.label)}</dt><dd>Rank ${escapeHtml(r)} · ${escapeHtml(p)} pts · ${escapeHtml(behind)}</dd></div>`;
            })
            .join("")}</dl>`;

    tooltip.innerHTML = `
      <div class="manager-chart-tooltip-title">GW\u00A0${escapeHtml(String(gwVal))}</div>
      ${dl}
    `;
    placeTooltip(clientX, clientY);
  };

  const showRangeTooltip = (localA, localB, clientX, clientY) => {
    const gwA = viewGws[Math.min(localA, localB)];
    const gwB = viewGws[Math.max(localA, localB)];
    const title = gwA === gwB ? `GW\u00A0${gwA}` : `GW\u00A0${gwA}\u2013${gwB}`;

    tooltip.innerHTML = `<div class="manager-chart-tooltip-title">${escapeHtml(title)}</div>`;
    placeTooltip(clientX, clientY);
  };

  const hideTooltip = () => {
    for (const cross of crosshairs) {
      cross.setAttribute("opacity", "0");
    }

    tooltip.hidden = true;
  };

  const showBrush = (localA, localB) => {
    const lo = Math.min(localA, localB);
    const hi = Math.max(localA, localB);
    const gwMin = viewGws[0];
    const gwMax = viewGws.at(-1);
    const gwSpan = Math.max(1, gwMax - gwMin);
    const halfSlot = gwMax === gwMin ? plotW / 2 : plotW / gwSpan / 2;
    let left = Math.min(xAt(viewGws[lo]), xAt(viewGws[hi])) - halfSlot;
    let right = Math.max(xAt(viewGws[lo]), xAt(viewGws[hi])) + halfSlot;
    left = Math.max(pad.l, left);
    right = Math.min(pad.l + plotW, right);

    for (const svg of chartSvgs) {
      svg.classList.add("is-brushing");
      const brush = svg.querySelector(".league-chart-brush");

      if (!brush) {
        continue;
      }

      brush.setAttribute("x", left.toFixed(1));
      brush.setAttribute("y", String(pad.t));
      brush.setAttribute("width", Math.max(1, right - left).toFixed(1));
      brush.setAttribute("height", String(plotH));
      brush.setAttribute("opacity", "1");
    }
  };

  const clearBrush = () => {
    for (const svg of chartSvgs) {
      svg.classList.remove("is-brushing");
      const brush = svg.querySelector(".league-chart-brush");

      if (brush) {
        brush.setAttribute("opacity", "0");
      }
    }
  };

  const setView = (start, end) => {
    const nextStart = Math.max(0, Math.min(start, end));
    const nextEnd = Math.min(gws.length - 1, Math.max(start, end));

    if (nextEnd <= nextStart || (nextStart === viewStart && nextEnd === viewEnd)) {
      return;
    }

    viewStart = nextStart;
    viewEnd = nextEnd;
    hideTooltip();
    paint();
  };

  /** @type {{ svg: SVGSVGElement, pointerId: number, startClientX: number, startIdx: number, moved: boolean } | null} */
  let drag = null;

  const onDown = (event) => {
    if (event.button !== 0) {
      return;
    }

    const svg = event.currentTarget;
    const rect = svg.getBoundingClientRect();
    drag = {
      svg,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startIdx: nearestIndex(event.clientX, rect),
      moved: false,
    };

    try {
      svg.setPointerCapture(event.pointerId);
    } catch {
      // Capture needs an active pointer. Dragging still tracks this chart.
    }

    showTooltip(drag.startIdx, event.clientX, event.clientY);
  };

  const onMove = (event) => {
    const svg = event.currentTarget;

    if (drag && drag.svg === svg && event.pointerId === drag.pointerId) {
      if (Math.abs(event.clientX - drag.startClientX) > 5) {
        drag.moved = true;
      }

      if (drag.moved) {
        const idx = nearestIndex(event.clientX, svg.getBoundingClientRect());

        for (const cross of crosshairs) {
          cross.setAttribute("opacity", "0");
        }

        showBrush(drag.startIdx, idx);
        showRangeTooltip(drag.startIdx, idx, event.clientX, event.clientY);

        return;
      }
    }

    if (drag) {
      return;
    }

    const idx = nearestIndex(event.clientX, svg.getBoundingClientRect());
    showTooltip(idx, event.clientX, event.clientY);
  };

  const onUp = (event) => {
    if (!drag || event.pointerId !== drag.pointerId || event.currentTarget !== drag.svg) {
      return;
    }

    const svg = drag.svg;
    const endIdx = nearestIndex(event.clientX, svg.getBoundingClientRect());
    const moved = drag.moved;
    const startIdx = drag.startIdx;
    drag = null;
    clearBrush();

    try {
      if (svg.hasPointerCapture?.(event.pointerId)) {
        svg.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Already released.
    }

    if (moved) {
      const a = viewStart + Math.min(startIdx, endIdx);
      const b = viewStart + Math.max(startIdx, endIdx);

      if (b > a) {
        setView(a, b);

        return;
      }
    }

    showTooltip(endIdx, event.clientX, event.clientY);
  };

  const onLeave = (event) => {
    if (drag && drag.svg === event.currentTarget) {
      return;
    }

    if (!drag) {
      hideTooltip();
    }
  };

  const onDblClick = (event) => {
    event.preventDefault();

    if (viewStart !== 0 || viewEnd !== gws.length - 1) {
      drag = null;
      clearBrush();
      setView(0, gws.length - 1);
    }
  };

  for (const svg of chartSvgs) {
    svg.addEventListener("pointerdown", onDown);
    svg.addEventListener("pointermove", onMove);
    svg.addEventListener("pointerup", onUp);
    svg.addEventListener("pointercancel", onUp);
    svg.addEventListener("pointerleave", onLeave);
    svg.addEventListener("dblclick", onDblClick);
  }

  const refreshSeries = () => {
    paint();
  };

  const removeLegend = wireLeagueChartLegend(section, refreshSeries);

  const selectAllBtns = [...section.querySelectorAll(".league-chart-select-all")];
  const deselectAllBtns = [...section.querySelectorAll(".league-chart-deselect-all")];

  /** @type {() => void} */
  let removeBulkSeriesHandlers = () => {};

  if (selectAllBtns.length && deselectAllBtns.length) {
    const applyAllChecked = (checked) => {
      for (const toggle of section.querySelectorAll(".league-chart-series-toggle")) {
        toggle.checked = checked;
        applyLeagueChartSeriesToggle(section, toggle);
      }

      refreshSeries();
    };

    const onSelectAll = () => applyAllChecked(true);
    const onDeselectAll = () => applyAllChecked(false);

    for (const button of selectAllBtns) {
      button.addEventListener("click", onSelectAll);
    }

    for (const button of deselectAllBtns) {
      button.addEventListener("click", onDeselectAll);
    }

    removeBulkSeriesHandlers = () => {
      for (const button of selectAllBtns) {
        button.removeEventListener("click", onSelectAll);
      }

      for (const button of deselectAllBtns) {
        button.removeEventListener("click", onDeselectAll);
      }
    };
  }

  const resetBtn = section.querySelector(".league-chart-reset-range");

  const onReset = () => {
    drag = null;
    clearBrush();
    setView(0, gws.length - 1);
  };

  resetBtn?.addEventListener("click", onReset);

  section._leagueChartTeardown = () => {
    removeLegend();
    removeBulkSeriesHandlers();
    resetBtn?.removeEventListener("click", onReset);
    drag = null;

    for (const svg of chartSvgs) {
      svg.removeEventListener("pointerdown", onDown);
      svg.removeEventListener("pointermove", onMove);
      svg.removeEventListener("pointerup", onUp);
      svg.removeEventListener("pointercancel", onUp);
      svg.removeEventListener("pointerleave", onLeave);
      svg.removeEventListener("dblclick", onDblClick);
      svg.classList.remove("is-brushing");
    }

    hideTooltip();
  };

  paint();
  section.hidden = false;
}

function buildManagerStatCells(stats) {
  const cell = (label, value, sub = "") => `
    <div class="manager-stat-cell">
      <span class="manager-stat-label">${escapeHtml(label)}</span>
      <span class="manager-stat-value">${escapeHtml(value)}</span>
      ${sub ? `<span class="manager-stat-sub">${escapeHtml(sub)}</span>` : ""}
    </div>`;

  return `
    ${cell("RANK", stats.overallRank, stats.rankSub)}
    ${cell("POINTS", stats.totalPoints, stats.ptsPerGw)}
    ${cell("TEAM VALUE", stats.teamValue, "")}
    ${cell("BEST GW RANK", stats.bestGwRank, stats.bestGwRankSub)}
    ${cell("BEST GW SCORE", stats.bestGwScore, stats.bestGwScoreSub)}
    ${cell("TOTAL TRANSFERS", stats.totalTransfers, stats.transfersPerGw)}
  `;
}

function computeManagerDashboardStats(rows, totalPlayers) {
  const withPoints = rows.filter((r) => r.points != null);
  const played = withPoints.length;
  const last = rows.length ? rows.at(-1) : null;
  const latestHist = last?.totalPoints;

  let overallRank = "—";
  let rankSub = "";

  if (last?.overallRank != null) {
    overallRank = formatCount(last.overallRank);
    const topPct = formatTopPercentOfAllManagers(last.overallRank, totalPlayers);

    if (topPct != null) {
      rankSub = `Top ${topPct}% of all managers`;
    }
  }

  let totalPoints = "—";
  let ptsPerGw = "";

  if (latestHist != null && played > 0) {
    totalPoints = formatCount(latestHist);
    ptsPerGw = `${formatFixed(latestHist / played, 1)}/GW`;
  }

  let teamValue = "—";

  if (last?.value != null) {
    const m = fplTeamValueToMillion(last.value);

    if (m != null) {
      teamValue = `${formatFixed(m, 1)}M`;
    }
  }

  const gwRanks = rows.map((r) => r.gwRank).filter((v) => v != null && Number.isFinite(Number(v)));
  let bestGwRank = "—";
  let bestGwRankSub = "";

  if (gwRanks.length) {
    const best = Math.min(...gwRanks.map(Number));
    const at = rows.find((r) => Number(r.gwRank) === best);
    bestGwRank = formatCount(best);

    if (at?.gw != null) {
      bestGwRankSub = `GW${at.gw}`;
    }
  }

  const scores = rows.map((r) => r.points).filter((v) => v != null && Number.isFinite(Number(v)));
  let bestGwScore = "—";
  let bestGwScoreSub = "";

  if (scores.length) {
    const best = Math.max(...scores.map(Number));
    const at = rows.find((r) => Number(r.points) === best);
    bestGwScore = formatCount(best);

    if (at?.gw != null) {
      bestGwScoreSub = `GW${at.gw}`;
    }
  }

  const transfers = rows.reduce((sum, r) => sum + (Number(r.transfers) || 0), 0);
  let transfersPerGw = "";

  if (played > 0) {
    transfersPerGw = `${formatFixed(transfers / played, 1)}/GW`;
  }

  return {
    overallRank,
    rankSub,
    totalPoints,
    ptsPerGw,
    teamValue,
    bestGwRank,
    bestGwRankSub,
    bestGwScore,
    bestGwScoreSub,
    totalTransfers: formatCount(transfers),
    transfersPerGw,
  };
}

function renderManagerChipBadges(manager) {
  const chips = manager.chips ?? [];

  if (!chips.length) {
    return '<p class="manager-chip-empty">No chips logged yet.</p>';
  }

  return chips
    .map((chip) => {
      const label = formatChip(chip.name);
      const gwPart = chip.event != null ? ` \u00B7 ${chip.event}` : "";
      const title = [label, chip.event != null ? `GW ${chip.event}` : ""].filter(Boolean).join(" · ");

      return `<span class="manager-chip-badge" title="${escapeHtml(title)}">${escapeHtml(label)}${escapeHtml(gwPart)}</span>`;
    })
    .join("");
}

function wireManagerChartSeriesToggles(svg) {
  const dashboard = svg.closest("#manager-dashboard");

  if (!dashboard) {
    return () => {};
  }

  const toggles = [...dashboard.querySelectorAll(".manager-chart-series-toggle")];

  const applyVisibility = (toggle) => {
    const key = toggle.dataset.series;

    if (!key) {
      return;
    }

    const path = svg.querySelector(`.manager-chart-series--${key}`);
    const item = toggle.closest(".manager-chart-legend-item");

    if (path) {
      path.setAttribute("visibility", toggle.checked ? "visible" : "hidden");
    }

    if (item) {
      item.classList.toggle("is-off", !toggle.checked);
    }
  };

  const onChange = (event) => {
    applyVisibility(event.target);
  };

  for (const toggle of toggles) {
    toggle.addEventListener("change", onChange);
    applyVisibility(toggle);
  }

  return () => {
    for (const toggle of toggles) {
      toggle.removeEventListener("change", onChange);
    }
  };
}

function resetManagerChartLegendToggles() {
  const dashboard = document.querySelector("#manager-dashboard");

  if (!dashboard) {
    return;
  }

  for (const toggle of dashboard.querySelectorAll(".manager-chart-series-toggle")) {
    toggle.checked = true;
  }

  for (const item of dashboard.querySelectorAll(".manager-chart-legend-item")) {
    item.classList.remove("is-off");
  }
}

function renderManagerPerformanceChart(svg, tooltip, rows, totalPlayers) {
  const W = 800;
  const H = 280;
  const pad = { l: 44, r: 20, t: 18, b: 52 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;

  if (!rows.length) {
    svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#94a3b8" font-size="14">No gameweek data to chart yet.</text>`;
    tooltip.hidden = true;

    return () => {};
  }

  const gwMin = rows[0].gw;
  const gwMax = rows.at(-1).gw;
  const gwSpan = Math.max(1, gwMax - gwMin);

  const xAt = (gw) => pad.l + ((gw - gwMin) / gwSpan) * plotW;

  const normOverall = normalizeToUnitInterval(
    rows.map((r) => r.overallRank),
    true,
  );
  const normGwRank = normalizeToUnitInterval(
    rows.map((r) => r.gwRank),
    true,
  );
  const normPoints = normalizeToUnitInterval(
    rows.map((r) => r.points),
    false,
  );
  const normBench = normalizeToUnitInterval(
    rows.map((r) => r.bench),
    false,
  );

  const yAt = (t) => (t == null ? null : pad.t + (1 - t) * plotH);

  const linePath = (norms) => {
    const parts = [];

    for (let i = 0; i < rows.length; i += 1) {
      const t = norms[i];

      if (t == null) {
        continue;
      }

      const x = xAt(rows[i].gw);
      const y = yAt(t);

      if (y == null) {
        continue;
      }

      parts.push(`${parts.length ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`);
    }

    return parts.join(" ");
  };

  const chipDots = rows
    .filter((r) => r.chip)
    .map((r) => {
      const cx = xAt(r.gw);
      const cy = H - pad.b + 8;
      const label = formatChip(r.chip);
      const tip = `${label} · GW${r.gw}`;
      const kind = managerChartChipKindClass(r.chip);
      const accent = managerChartChipAccent(r.chip);
      const fillBg = "#0f172a";

      return `<g class="manager-chart-chip-marker manager-chart-chip-marker--${kind}">
        <circle cx="${cx.toFixed(1)}" cy="${cy}" r="9" fill="${fillBg}" stroke="${accent}" stroke-width="1.75" style="fill:${fillBg};stroke:${accent};stroke-width:1.75px"/>
        <text x="${cx.toFixed(1)}" y="${cy}" text-anchor="middle" dominant-baseline="central" fill="${accent}" font-size="8.5" font-weight="800" font-family="system-ui,-apple-system,BlinkMacSystemFont,sans-serif" style="fill:${accent}">${escapeHtml(label)}</text>
        <title>${escapeHtml(tip)}</title>
      </g>`;
    })
    .join("");

  const xTicks = [];
  const tickStep = gwSpan > 18 ? 2 : 1;

  for (let g = gwMin; g <= gwMax; g += tickStep) {
    xTicks.push(`<text x="${xAt(g).toFixed(1)}" y="${H - 22}" text-anchor="middle" fill="#64748b" font-size="11">${g}</text>`);
  }

  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.setAttribute("role", "img");
  svg.setAttribute(
    "aria-label",
    "Line chart of overall rank, gameweek rank, gameweek points, and bench points by gameweek; chip markers show TC, BB, FH, or WC where played",
  );
  svg.innerHTML = `
    <line class="manager-chart-crosshair" x1="0" y1="${pad.t}" x2="0" y2="${pad.t + plotH}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="4 4" opacity="0" pointer-events="none"/>
    <path class="manager-chart-series manager-chart-series--overall" d="${linePath(normOverall)}" fill="none" stroke="${MANAGER_CHART_COLORS.overall}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <path class="manager-chart-series manager-chart-series--gwRank" d="${linePath(normGwRank)}" fill="none" stroke="${MANAGER_CHART_COLORS.gwRank}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <path class="manager-chart-series manager-chart-series--points" d="${linePath(normPoints)}" fill="none" stroke="${MANAGER_CHART_COLORS.points}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <path class="manager-chart-series manager-chart-series--bench" d="${linePath(normBench)}" fill="none" stroke="${MANAGER_CHART_COLORS.bench}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${chipDots}
    ${xTicks.join("")}
  `;

  const crosshair = svg.querySelector(".manager-chart-crosshair");

  const nearestRow = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const scaleX = rect.width / W;
    const padLPx = pad.l * scaleX;
    const plotWPx = plotW * scaleX;
    const x = clientX - rect.left;
    const ratio = plotWPx > 0 ? Math.min(1, Math.max(0, (x - padLPx) / plotWPx)) : 0;
    const idx = Math.round(ratio * Math.max(0, rows.length - 1));

    return rows[idx];
  };

  const showTooltip = (row, clientX, clientY) => {
    crosshair.setAttribute("opacity", "0.55");
    crosshair.setAttribute("x1", xAt(row.gw).toFixed(1));
    crosshair.setAttribute("x2", xAt(row.gw).toFixed(1));

    const or = row.overallRank != null ? formatCount(row.overallRank) : "—";
    const gr = row.gwRank != null ? formatCount(row.gwRank) : "—";
    const pt = row.points != null ? formatCount(row.points) : "—";
    const bn = row.bench != null ? formatCount(row.bench) : "—";

    const topOverallPct = formatTopPercentOfAllManagers(row.overallRank, totalPlayers);
    const ch = row.chip ? formatChip(row.chip) : "—";

    tooltip.innerHTML = `
      <div class="manager-chart-tooltip-title">GW\u00A0${escapeHtml(String(row.gw))}</div>
      <dl class="manager-chart-tooltip-dl">
        <div><dt>Overall rank</dt><dd>${escapeHtml(or)}</dd></div>
        <div><dt>GW rank</dt><dd>${escapeHtml(gr)}</dd></div>
        <div><dt>Top of all managers</dt><dd>${topOverallPct != null ? escapeHtml(`${topOverallPct}%`) : "—"}</dd></div>
        <div><dt>GW points</dt><dd>${escapeHtml(pt)}</dd></div>
        <div><dt>Points on bench</dt><dd>${escapeHtml(bn)}</dd></div>
        <div><dt>Chip</dt><dd>${escapeHtml(ch)}</dd></div>
      </dl>
    `;
    tooltip.hidden = false;
    tooltip.style.position = "fixed";
    const tw = tooltip.offsetWidth;
    const th = tooltip.offsetHeight;
    const offset = 14;
    const margin = 10;
    let left = clientX + offset;
    let top = clientY + offset;

    if (left + tw > window.innerWidth - margin) {
      left = clientX - tw - offset;
    }

    if (top + th > window.innerHeight - margin) {
      top = clientY - th - offset;
    }

    left = Math.max(margin, Math.min(left, window.innerWidth - tw - margin));
    top = Math.max(margin, Math.min(top, window.innerHeight - th - margin));

    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  };

  const hideTooltip = () => {
    crosshair.setAttribute("opacity", "0");
    tooltip.hidden = true;
  };

  const removeToggles = wireManagerChartSeriesToggles(svg);

  const onMove = (event) => {
    const row = nearestRow(event.clientX);
    showTooltip(row, event.clientX, event.clientY);
  };

  const onLeave = () => hideTooltip();

  svg.addEventListener("pointermove", onMove);
  svg.addEventListener("pointerleave", onLeave);
  svg.addEventListener("pointerdown", onMove);

  return () => {
    removeToggles();
    svg.removeEventListener("pointermove", onMove);
    svg.removeEventListener("pointerleave", onLeave);
    svg.removeEventListener("pointerdown", onMove);
  };
}

function initManagerDashboard(manager, data, team) {
  const root = document.querySelector("#manager-dashboard");

  if (!root) {
    return;
  }

  const headlineEl = document.querySelector("#manager-dashboard-headline");
  const gridEl = document.querySelector("#manager-stat-grid");
  const chipsEl = document.querySelector("#manager-chip-badges");
  const svg = document.querySelector("#manager-chart-svg");
  const tooltip = document.querySelector("#manager-chart-tooltip");

  if (!headlineEl || !gridEl || !chipsEl || !svg || !tooltip) {
    return;
  }

  root.hidden = false;
  headlineEl.textContent = [data.seasonName ?? data.season, team.entryName].filter(Boolean).join(" ");

  const rows = buildManagerGameweekRows(manager);
  const stats = computeManagerDashboardStats(rows, data.totalPlayers ?? null);

  gridEl.innerHTML = buildManagerStatCells(stats);
  chipsEl.innerHTML = renderManagerChipBadges(manager);

  if (root._chartTeardown) {
    root._chartTeardown();
    root._chartTeardown = null;
  }

  resetManagerChartLegendToggles();
  root._chartTeardown = renderManagerPerformanceChart(svg, tooltip, rows, data.totalPlayers ?? null);
}

function hideManagerDashboard() {
  const root = document.querySelector("#manager-dashboard");

  if (!root) {
    return;
  }

  root.hidden = true;

  if (root._chartTeardown) {
    root._chartTeardown();
    root._chartTeardown = null;
  }
}

function hideManagerSquad() {
  const root = document.querySelector("#manager-squad");

  if (root) {
    root.hidden = true;
  }
}

function squadEventsWithPicks(manager) {
  return [...(manager?.eventDetails ?? [])]
    .filter((event) => Array.isArray(event.picks) && event.picks.length > 0)
    .sort((left, right) => Number(left.event) - Number(right.event));
}

function latestSquadEvent(manager) {
  const events = squadEventsWithPicks(manager);

  return events.length ? events[events.length - 1] : null;
}

function playerLookupRow(data, elementId) {
  return data?.playerLookup?.[String(elementId)] ?? null;
}

const TEAM_CODE_BY_SHORT = {
  ARS: 3,
  AVL: 7,
  BOU: 91,
  BRE: 94,
  BHA: 36,
  BUR: 90,
  CHE: 8,
  COV: 9,
  CRY: 31,
  EVE: 11,
  FUL: 54,
  HUL: 88,
  IPS: 40,
  LEE: 2,
  LEI: 13,
  LIV: 14,
  MCI: 43,
  MUN: 1,
  NEW: 4,
  NFO: 17,
  SHU: 49,
  SOU: 20,
  SUN: 56,
  TOT: 6,
  WHU: 21,
  WOL: 39,
};

function playerShirtUrl(player, elementType) {
  const teamCode = player?.teamCode ?? TEAM_CODE_BY_SHORT[player?.teamShort] ?? null;

  if (teamCode == null || teamCode === "") {
    return null;
  }

  const keeperSuffix = Number(elementType) === 1 ? "_1" : "";

  return `https://fantasy.premierleague.com/dist/img/shirts/standard/shirt_${teamCode}${keeperSuffix}-110.webp`;
}

function gameweekPlayerStat(data, eventId, elementId) {
  return data?.gameweekPlayerStats?.[String(eventId)]?.[String(elementId)] ?? null;
}

function pickDisplayPoints(pick, stat) {
  if (!stat || stat.points == null || !Number.isFinite(Number(stat.points))) {
    return null;
  }

  const raw = Number(stat.points);
  const multiplier = Number(pick?.multiplier);

  if (Number.isFinite(multiplier) && multiplier > 0) {
    return raw * multiplier;
  }

  return raw;
}

function benchSlotLabel(pick, benchPicks) {
  if (Number(pick.element_type) === 1) {
    return "GKP";
  }

  const outfield = benchPicks.filter((candidate) => Number(candidate.element_type) !== 1);
  const index = outfield.findIndex((candidate) => candidate.element === pick.element) + 1;
  const position = { 2: "DEF", 3: "MID", 4: "FWD" }[Number(pick.element_type)] ?? "";

  return `${index}. ${position}`.trim();
}

function eventHasPlayerStats(data, eventId) {
  const stats = data?.gameweekPlayerStats?.[String(eventId)];

  return Boolean(stats && Object.keys(stats).length);
}

function renderSquadPlayerCard(
  pick,
  data,
  eventId,
  { bench = false, subbedIn = false, subbedOut = false, showPoints = true } = {},
) {
  const player = playerLookupRow(data, pick.element);
  const name = player?.webName ?? `Player #${formatCount(pick.element)}`;
  const team = player?.teamShort ?? "";
  const elementType = pick.element_type ?? player?.elementType;
  const shirtUrl = playerShirtUrl(player, elementType);
  const points = showPoints ? pickDisplayPoints(pick, gameweekPlayerStat(data, eventId, pick.element)) : null;
  const pointsLabel = points == null ? "—" : formatCount(points);
  const captainBadge = pick.is_captain
    ? '<span class="fpl-player-badge" title="Captain">C</span>'
    : pick.is_vice_captain
      ? '<span class="fpl-player-badge fpl-player-badge--v" title="Vice-captain">V</span>'
      : "";
  const subBadge = subbedIn
    ? '<span class="fpl-player-sub" title="Came on as an automatic substitute">IN</span>'
    : subbedOut
      ? '<span class="fpl-player-sub" title="Substituted off">OUT</span>'
      : "";
  const shirt = shirtUrl
    ? `<img class="fpl-player-shirt" src="${escapeHtml(shirtUrl)}" alt="" width="58" height="66" decoding="async" referrerpolicy="no-referrer" onerror="this.hidden=true;this.nextElementSibling.hidden=false" />
       <span class="fpl-player-shirt-fallback" hidden>${escapeHtml(team || "XI")}</span>`
    : `<span class="fpl-player-shirt-fallback">${escapeHtml(team || "XI")}</span>`;
  const title = [name, team, points == null ? null : `${formatCount(points)} pts`].filter(Boolean).join(" · ");
  const pointsHtml = showPoints ? `<div class="fpl-player-points">${escapeHtml(pointsLabel)}</div>` : "";

  return `
    <div class="fpl-player${bench ? " is-benched" : ""}${subbedOut ? " is-subbed-out" : ""}" title="${escapeHtml(title)}">
      <div class="fpl-player-shirt-wrap">
        ${shirt}
        ${captainBadge}
        ${subBadge}
      </div>
      <div class="fpl-player-name">${escapeHtml(name)}</div>
      ${pointsHtml}
    </div>
  `;
}

function renderSquadGameweekNav(root, events, selectedEventId) {
  const prev = document.querySelector("#manager-squad-prev");
  const next = document.querySelector("#manager-squad-next");
  const select = document.querySelector("#manager-squad-gw");

  if (!prev || !next || !select) {
    return;
  }

  const selectedIndex = events.findIndex((event) => Number(event.event) === Number(selectedEventId));

  select.innerHTML = events
    .map((event) => {
      const selected = Number(event.event) === Number(selectedEventId) ? " selected" : "";
      const chip = formatChip(event.activeChip);
      const chipSuffix = chip && chip !== "-" ? ` · ${chip}` : "";

      return `<option value="${event.event}"${selected}>GW${event.event}${chipSuffix}</option>`;
    })
    .join("");

  prev.disabled = selectedIndex <= 0;
  next.disabled = selectedIndex < 0 || selectedIndex >= events.length - 1;
  root._squadEvents = events;
}

function wireSquadGameweekNav(root) {
  if (root._squadNavWired) {
    return;
  }

  const prev = document.querySelector("#manager-squad-prev");
  const next = document.querySelector("#manager-squad-next");
  const select = document.querySelector("#manager-squad-gw");

  if (!prev || !next || !select) {
    return;
  }

  const showRelativeGameweek = (delta) => {
    const state = root._squadState;
    const events = state?.events ?? [];
    const index = events.findIndex((event) => Number(event.event) === Number(state?.eventId));
    const nextEvent = events[index + delta];

    if (!state || !nextEvent) {
      return;
    }

    renderManagerSquad(state.manager, state.data, nextEvent.event);
  };

  prev.addEventListener("click", () => showRelativeGameweek(-1));
  next.addEventListener("click", () => showRelativeGameweek(1));
  select.addEventListener("change", () => {
    const state = root._squadState;

    if (!state) {
      return;
    }

    renderManagerSquad(state.manager, state.data, Number(select.value));
  });

  root._squadNavWired = true;
}

function renderManagerSquad(manager, data, eventId = null) {
  const root = document.querySelector("#manager-squad");
  const meta = document.querySelector("#manager-squad-meta");
  const pitch = document.querySelector("#manager-squad-pitch");

  if (!root || !meta || !pitch) {
    return;
  }

  const events = squadEventsWithPicks(manager);
  const event =
    events.find((candidate) => Number(candidate.event) === Number(eventId)) ?? latestSquadEvent(manager);

  if (!event) {
    root.hidden = true;
    root._squadState = null;
    return;
  }

  root._squadState = { manager, data, events, eventId: event.event };
  wireSquadGameweekNav(root);
  renderSquadGameweekNav(root, events, event.event);

  const picks = [...event.picks].sort((a, b) => Number(a.position) - Number(b.position));
  const starters = picks.filter((pick) => Number(pick.position) <= 11);
  const bench = picks.filter((pick) => Number(pick.position) >= 12);
  const subbedOut = new Set((event.automaticSubs ?? []).map((sub) => Number(sub.element_out)));
  const subbedIn = new Set((event.automaticSubs ?? []).map((sub) => Number(sub.element_in)));
  const rows = [1, 2, 3, 4]
    .map((elementType) => starters.filter((pick) => Number(pick.element_type) === elementType))
    .filter((row) => row.length > 0);
  const showPoints = eventHasPlayerStats(data, event.event);
  const history = event.entryHistory ?? {};
  const chip = formatChip(event.activeChip);
  const points = formatGameweekPoints({ entryHistory: history });
  const officialUrl = eventUrl(manager.id, event.event);
  const metaParts = [`GW${event.event}`];

  if (chip && chip !== "-") {
    metaParts.push(chip);
  }

  if (history.points != null) {
    metaParts.push(`${points} pts`);
  }

  root.hidden = false;
  meta.innerHTML = officialUrl
    ? `${escapeHtml(metaParts.join(" · "))} · <a class="team-link" href="${escapeHtml(officialUrl)}" target="_blank" rel="noopener noreferrer">FPL</a>`
    : escapeHtml(metaParts.join(" · "));

  const pitchRows = rows
    .map(
      (row) => `
        <div class="fpl-pitch-row">
          ${row
            .map((pick) =>
              renderSquadPlayerCard(pick, data, event.event, {
                subbedIn: subbedIn.has(Number(pick.element)),
                subbedOut: subbedOut.has(Number(pick.element)),
                showPoints,
              }),
            )
            .join("")}
        </div>
      `,
    )
    .join("");

  const benchHtml = bench.length
    ? `
      <div class="fpl-bench">
        <p class="fpl-bench-label">Substitutes</p>
        <div class="fpl-bench-row">
          ${bench
            .map(
              (pick) => `
                <div class="fpl-bench-slot">
                  <p class="fpl-bench-pos">${escapeHtml(benchSlotLabel(pick, bench))}</p>
                  ${renderSquadPlayerCard(pick, data, event.event, {
                    bench: true,
                    subbedIn: subbedIn.has(Number(pick.element)),
                    subbedOut: subbedOut.has(Number(pick.element)),
                    showPoints,
                  })}
                </div>
              `,
            )
            .join("")}
        </div>
      </div>
    `
    : "";

  pitch.innerHTML = `
    <div class="fpl-pitch">
      <div class="fpl-pitch-markings" aria-hidden="true">
        <svg viewBox="0 0 560 430" preserveAspectRatio="none">
          <rect x="18" y="12" width="524" height="406" fill="none" stroke="rgba(255,255,255,0.72)" stroke-width="3" />
          <path d="M18 12 H542" fill="none" stroke="rgba(255,255,255,0.72)" stroke-width="3" />
          <rect x="168" y="12" width="224" height="78" fill="none" stroke="rgba(255,255,255,0.72)" stroke-width="3" />
          <rect x="214" y="12" width="132" height="36" fill="none" stroke="rgba(255,255,255,0.72)" stroke-width="3" />
          <circle cx="280" cy="418" r="54" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="3" />
          <path d="M18 418 H542" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="3" />
        </svg>
      </div>
      <div class="fpl-pitch-rows">${pitchRows}</div>
      ${benchHtml}
    </div>
  `;
}

function resolveManagerLookup(data) {
  const params = new URLSearchParams(window.location.search);
  const identity =
    findIdentityById(params.get("manager")) ??
    (params.get("id") ? findIdentityForEntry(params.get("id")) : null);
  const rawId = params.get("id") != null && params.get("id") !== "" ? Number(params.get("id")) : null;
  let entryId = identity
    ? resolveEntryIdForIdentity(identity, data, seasonContext.selectedSeason)
    : Number.isFinite(rawId) && rawId > 0
      ? rawId
      : null;

  if (entryId != null && (!Number.isFinite(Number(entryId)) || Number(entryId) <= 0)) {
    entryId = null;
  }

  return { identity, entryId };
}

function renderManagerPage(data) {
  const { identity, entryId } = resolveManagerLookup(data);
  const manager = entryId != null ? data.managers.find((candidate) => candidate.id === entryId) : null;
  const team = entryId != null ? teamForEntry(data, entryId) : null;
  const name = document.querySelector("#manager-name");
  const summary = document.querySelector("#manager-summary");
  const body = document.querySelector("#manager-gameweeks");

  if (!name || !summary || !body) {
    return;
  }

  if (!manager || !team) {
    const seasonLabel = data.seasonName ?? seasonContext.selectedSeason ?? "this season";
    const mappedId = identity ? identitySeasonEntryId(identity, seasonContext.selectedSeason) : null;

    name.textContent = identity?.name ?? "Manager Not Found";

    if (identity && mappedId != null) {
      summary.textContent = `${seasonLabel} has no league snapshot yet for team ${formatCount(mappedId)}. The ID is saved; data will show after a fetch once the FPL leagues have teams.`;
    } else if (identity) {
      summary.textContent = `No FPL team ID mapped for ${seasonLabel} yet. Add it in docs/data/managers.json.`;
    } else {
      summary.textContent = "Check the manager link and try again.";
    }

    body.innerHTML = '<tr><td colspan="7">No manager data found.</td></tr>';
    hideManagerDashboard();
    hideManagerSquad();

    return;
  }

  name.textContent = team.entryName;
  summary.textContent = `${identity?.name ?? team.playerName} · ${divisionLabels(data, manager.divisions).join(", ") || "RVFA"}`;

  initManagerDashboard(manager, data, team);
  renderManagerSquad(manager, data);
  const openingFtByGameweek = rvfaOpeningFreeTransfersByGameweek(manager);

  body.innerHTML = [...manager.eventDetails]
    .reverse()
    .map((event) => {
      const history = event.entryHistory ?? {};
      const chipResetRow =
        event.event === 19
          ? '<tr class="chip-reset-row"><td colspan="7">Chips reset between Gameweek 19 and Gameweek 20</td></tr>'
          : "";

      const transfersHere = transfersForGameweek(manager, event.event);
      const hasTransferBreakdown = transfersHere.length > 0;
      const expandCtrl = hasTransferBreakdown
        ? `<button type="button" class="gw-transfer-expand" data-gw-expand="${event.event}" aria-expanded="false" aria-label="Show transfers for gameweek ${event.event}">\u25B8</button>`
        : `<span class="gw-transfer-expand-slot" aria-hidden="true"></span>`;

      const transfersDetailRow = hasTransferBreakdown
        ? `<tr class="manager-gw-transfers-row" hidden data-gw-transfers="${event.event}">
          <td colspan="7">${renderGameweekTransfersDetail(manager, data, event.event)}</td>
        </tr>`
        : "";

      const openingFt = openingFtByGameweek.get(Number(event.event));
      const openingFtDisplay = openingFt !== undefined ? formatCount(openingFt) : "—";

      return `
        ${chipResetRow}
        <tr>
          <td class="manager-gw-expand-cell">${expandCtrl}</td>
          <td>${eventLink(manager.id, event.event)}</td>
          <td>${formatGameweekPoints({ entryHistory: history })}</td>
          <td>${escapeHtml(formatChip(event.activeChip))}</td>
          <td>${openingFtDisplay}</td>
          <td>${history.total_points != null ? formatCount(history.total_points) : "-"}</td>
          <td>${history.overall_rank != null ? formatCount(history.overall_rank) : "-"}</td>
        </tr>
        ${transfersDetailRow}
      `;
    })
    .join("");

  wireManagerGameweekTransferRows(body);
}

async function loadChampionsLeagueConfig() {
  const response = await fetch(championsLeagueUrl, { cache: "no-cache" });

  if (!response.ok) {
    throw new Error(
      `Could not fetch ${championsLeagueUrl}: ${response.status} ${response.statusText}`,
    );
  }

  return response.json();
}

function netPointsForEvent(manager, eventId) {
  if (!manager?.eventDetails || eventId == null) {
    return null;
  }

  const detail = manager.eventDetails.find((event) => event.event === eventId);
  const history = detail?.entryHistory;

  if (history?.points == null || !Number.isFinite(Number(history.points))) {
    return null;
  }

  const transferHit = Number(history.event_transfers_cost) || 0;

  return Number(history.points) - transferHit;
}

function clTeamMap(seasonConfig) {
  const map = new Map();

  for (const team of seasonConfig.teams ?? []) {
    if (!team?.id) {
      continue;
    }

    const identity = findIdentityById(team.id);

    map.set(team.id, {
      id: team.id,
      name: team.name ?? identity?.name ?? team.id,
      identity,
    });
  }

  return map;
}

function clManagerForTeam(team, data, seasonKey) {
  if (!team?.identity) {
    return null;
  }

  const entryId = resolveEntryIdForIdentity(team.identity, data, seasonKey);

  if (entryId == null) {
    return null;
  }

  return data.managers?.find((candidate) => candidate.id === entryId) ?? null;
}

function resolveClMatch(match, teams, data, seasonKey) {
  const home = teams.get(match.home) ?? null;
  const away = teams.get(match.away) ?? null;
  const homeScore = netPointsForEvent(clManagerForTeam(home, data, seasonKey), match.event);
  const awayScore = netPointsForEvent(clManagerForTeam(away, data, seasonKey), match.event);

  return {
    event: match.event,
    home,
    away,
    homeScore,
    awayScore,
    complete: homeScore != null && awayScore != null,
  };
}

function managerSeasonTotal(manager) {
  if (!manager) {
    return null;
  }

  const latest = latestGameweek(manager);
  const fromLatest = latest?.total_points ?? latest?.entryHistory?.total_points ?? latest?.totalPoints;

  if (fromLatest != null && Number.isFinite(Number(fromLatest))) {
    return Number(fromLatest);
  }

  if (manager?.totalPoints != null && Number.isFinite(Number(manager.totalPoints))) {
    return Number(manager.totalPoints);
  }

  return null;
}

function emptyClRow(team, data, seasonKey) {
  const manager = clManagerForTeam(team, data, seasonKey);

  return {
    id: team.id,
    name: team.name,
    identity: team.identity,
    won: 0,
    drawn: 0,
    lost: 0,
    totalPoints: managerSeasonTotal(manager),
    pts: 0,
  };
}

function clGroupStandings(seasonConfig, data, seasonKey) {
  const teams = clTeamMap(seasonConfig);
  const rows = new Map();

  for (const team of teams.values()) {
    rows.set(team.id, emptyClRow(team, data, seasonKey));
  }

  const matches = (seasonConfig.groupStage?.matches ?? []).map((match) =>
    resolveClMatch(match, teams, data, seasonKey),
  );

  for (const match of matches) {
    if (!match.complete || !match.home || !match.away) {
      continue;
    }

    const homeRow = rows.get(match.home.id);
    const awayRow = rows.get(match.away.id);

    if (!homeRow || !awayRow) {
      continue;
    }

    if (match.homeScore > match.awayScore) {
      homeRow.won += 1;
      homeRow.pts += 3;
      awayRow.lost += 1;
    } else if (match.awayScore > match.homeScore) {
      awayRow.won += 1;
      awayRow.pts += 3;
      homeRow.lost += 1;
    } else {
      homeRow.drawn += 1;
      awayRow.drawn += 1;
      homeRow.pts += 1;
      awayRow.pts += 1;
    }
  }

  const standings = [...rows.values()].sort((rowA, rowB) => {
    if (rowB.pts !== rowA.pts) {
      return rowB.pts - rowA.pts;
    }

    const totalA = rowA.totalPoints ?? -1;
    const totalB = rowB.totalPoints ?? -1;

    if (totalB !== totalA) {
      return totalB - totalA;
    }

    return rowA.name.localeCompare(rowB.name);
  });

  return { matches, standings };
}

function renderClStandings(standings) {
  const body = document.querySelector("#cl-standings");

  if (!body) {
    return;
  }

  body.innerHTML = standings
    .map(
      (row, index) => `
        <tr class="${index < 4 ? "zone-qualify" : ""}">
          <td>${index + 1}</td>
          <td>${identityLink(row.identity, row.name)}</td>
          <td class="cl-stat">${formatCount(row.won)}</td>
          <td class="cl-stat">${formatCount(row.drawn)}</td>
          <td class="cl-stat">${formatCount(row.lost)}</td>
          <td class="cl-stat">${formatCount(row.totalPoints)}</td>
          <td class="cl-stat">${formatCount(row.pts)}</td>
        </tr>
      `,
    )
    .join("");
}

function clMatchWinnerSide(match) {
  if (!match?.complete || match.homeScore == null || match.awayScore == null) {
    return null;
  }

  if (match.homeScore > match.awayScore) {
    return "home";
  }

  if (match.awayScore > match.homeScore) {
    return "away";
  }

  return null;
}

function clScoreValue(score, isWinner) {
  const value = formatCount(score, "-");

  if (!isWinner) {
    return value;
  }

  return `<span class="cl-score-winner">${value}</span>`;
}

function clScoreCell(match) {
  if (match.homeScore == null && match.awayScore == null) {
    return "–";
  }

  const winner = clMatchWinnerSide(match);

  return `${clScoreValue(match.homeScore, winner === "home")} – ${clScoreValue(match.awayScore, winner === "away")}`;
}

function clTeamCell(match, side) {
  const team = side === "home" ? match.home : match.away;
  const name = team?.name ?? "TBD";
  const cellClass = side === "home" ? "cup-td-t1" : "cup-td-t2";
  const isWinner = clMatchWinnerSide(match) === side;
  const winnerClass = isWinner ? " cup-td-winner" : "";
  const winnerAttr = isWinner ? ' title="Winner"' : "";

  return `<td class="${cellClass}${winnerClass}"${winnerAttr}>${identityLink(team?.identity, name)}</td>`;
}

function renderClFixtures(matches) {
  const status = document.querySelector("#cl-fixtures-status");
  const container = document.querySelector("#cl-fixtures");

  if (!status || !container) {
    return;
  }

  if (!matches.length) {
    status.textContent = "No fixtures";
    container.innerHTML = '<p class="empty-state">No group stage fixtures yet.</p>';
    return;
  }

  const played = matches.filter((match) => match.complete).length;
  status.textContent = `${formatCount(played)} of ${formatCount(matches.length)} played`;

  const byEvent = new Map();

  for (const match of matches) {
    if (!byEvent.has(match.event)) {
      byEvent.set(match.event, []);
    }

    byEvent.get(match.event).push(match);
  }

  const roundRows = [...byEvent.entries()].flatMap(([event, roundMatches]) => {
    const titleRow = `
      <tr class="cup-round-label">
        <td colspan="3">
          <h3 class="cup-round-heading">Gameweek ${escapeHtml(String(event))}</h3>
        </td>
      </tr>`;

    const matchRows = roundMatches.map(
      (match) => `
        <tr>
          ${clTeamCell(match, "home")}
          <td class="cup-td-score">${clScoreCell(match)}</td>
          ${clTeamCell(match, "away")}
        </tr>`,
    );

    return [titleRow, ...matchRows];
  });

  container.innerHTML = `
    <div class="table-wrap cup-table-wrap">
      <table class="cup-matchups">
        <thead>
          <tr>
            <th class="cup-th-t1">Home</th>
            <th class="cup-th-score"><span class="th-long">Score</span><span class="th-short">Scr</span></th>
            <th class="cup-th-t2">Away</th>
          </tr>
        </thead>
        <tbody>
          ${roundRows.join("")}
        </tbody>
      </table>
    </div>`;
}

function renderClKnockout(knockout) {
  const status = document.querySelector("#cl-knockout-status");
  const container = document.querySelector("#cl-knockout");

  if (!status || !container) {
    return;
  }

  const pending = knockout?.status === "pending" || !knockout?.rounds?.length;
  const message = knockout?.message ?? "The knockout stage will be added later this season.";

  status.textContent = pending ? "Later this season" : "";
  container.innerHTML = `<p class="empty-state">${escapeHtml(message)}</p>`;
}

function renderClMissingSeason() {
  const tableBody = document.querySelector("#cl-standings");
  const fixturesStatus = document.querySelector("#cl-fixtures-status");
  const fixtures = document.querySelector("#cl-fixtures");
  const knockoutStatus = document.querySelector("#cl-knockout-status");
  const knockout = document.querySelector("#cl-knockout");

  if (tableBody) {
    tableBody.innerHTML =
      '<tr><td colspan="7" class="empty-state">No RVA Champions League for this season.</td></tr>';
  }

  if (fixturesStatus) {
    fixturesStatus.textContent = "";
  }

  if (fixtures) {
    fixtures.innerHTML = '<p class="empty-state">No RVA Champions League for this season.</p>';
  }

  if (knockoutStatus) {
    knockoutStatus.textContent = "";
  }

  if (knockout) {
    knockout.innerHTML = '<p class="empty-state">No RVA Champions League for this season.</p>';
  }
}

async function renderChampionsLeaguePage(data) {
  const config = await loadChampionsLeagueConfig();
  const seasonKey = seasonContext.selectedSeason;
  const seasonConfig = config.seasons?.[seasonKey];

  if (!seasonConfig) {
    renderClMissingSeason();
    return;
  }

  const { matches, standings } = clGroupStandings(seasonConfig, data, seasonKey);
  renderClStandings(standings);
  renderClFixtures(matches);
  renderClKnockout(seasonConfig.knockout);
}

async function main() {
  const page = document.body.dataset.page;

  if (page === "history") {
    await renderLeagueHistoryPage();
    finishAppLoading();
    return;
  }

  const manifest = await loadDataManifest();
  const identities = await loadManagerIdentities();
  const allowQuery =
    page === "overall" || page === "league" || page === "manager" || page === "champions-league";
  const selectedSeason = resolveSelectedSeasonKey(manifest, { allowQuery });

  if (!selectedSeason) {
    throw new Error("No seasons listed in the data manifest.");
  }

  setSeasonContext(manifest, selectedSeason, { identities });

  if (page === "manager") {
    const params = new URLSearchParams(window.location.search);
    const identity =
      findIdentityById(params.get("manager")) ??
      (params.get("id") ? findIdentityByEntryId(params.get("id")) : null);
    const seasonOptions = identity ? identitySeasonKeys(identity, manifest) : manifest.seasons;

    wireSeasonSelect(selectedSeason, { seasons: seasonOptions.length ? seasonOptions : manifest.seasons });
  } else {
    wireSeasonSelect(selectedSeason);
  }

  const data = await loadSeasonData(manifest, selectedSeason);
  seasonContext.data = data;

  setGeneratedAt(data);

  if (page === "home") {
    startGameweekDeadlineCountdown(data);
    renderManagerOfTheWeekHome(data);
    await renderHomePage();
    finishAppLoading();
    return;
  }

  if (page === "overall") {
    renderCombinedStandings(data);
    renderCup(
      [
        {
          leagueName: data.rvfaLeague?.name ?? "RVFA",
          cup: data.rvfaLeague?.cup ?? data.cup,
        },
      ],
      { includeLeagueName: false, prizeCaption: CUP_PRIZE_CAPTION.overall },
    );
    finishAppLoading();
    return;
  }

  if (page === "champions-league") {
    await renderChampionsLeaguePage(data);
    finishAppLoading();
    return;
  }

  if (page === "league") {
    const leagueKey = document.body.dataset.league;
    const league = data.divisions.find((division) => division.key === leagueKey);

    if (!league) {
      throw new Error(`Could not find league: ${leagueKey}`);
    }

    renderLeagueStandings(league, data);
    renderLeagueSeasonCharts(league, data);
    renderCup([{ leagueName: league.name, cup: league.cup }], {
      prizeCaption: CUP_PRIZE_CAPTION[leagueKey] ?? null,
    });
    await renderManagerOfTheMonth(leagueKey, league, data);
    finishAppLoading();
    return;
  }

  if (page === "manager") {
    renderManagerPage(data);
    finishAppLoading();
  }
}

main().catch((error) => {
  finishAppLoading();
  const statusElement =
    document.querySelector("#generated-at") ??
    document.querySelector("#league-count") ??
    document.querySelector("#motw-home-status") ??
    document.querySelector("#league-update-status") ??
    document.querySelector("#cup-status") ??
    document.querySelector("#motm-status") ??
    document.querySelector("#motm-live-status");

  if (statusElement) {
    statusElement.textContent = `Could not load data: ${error.message}`;
    return;
  }

  const mainElement = document.querySelector("main");
  if (mainElement) {
    const errorElement = document.createElement("p");
    errorElement.className = "empty-state";
    errorElement.textContent = `Could not load data: ${error.message}`;
    mainElement.append(errorElement);
  }
});
