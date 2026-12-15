// Settings 
const API = "https://api.tvmaze.com";
const NO_IMAGE = "img/no-image.svg";

// App state
const state = {
  shows: [],
  show: null,
  episodes: [],
  season: "all",
  hours: 2,
  searchId: 0
};

//  Shortcuts to page elements  
const $ = id => document.getElementById(id);
const statusBox = $("status");
const seasonSelect = $("season-select");
const chart = $("season-chart");

// Helpers 
function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

// Fetch data from API
async function getJSON(url) {
  let res;
  try {
    res = await fetch(url);
  } catch {
    throw new Error("Network error, check your internet connection");
  }
  if (!res.ok) throw new Error(`Server answered with status ${res.status}`);
  return res.json();
}

function setImage(img, show) {
  img.onerror = () => {
    img.onerror = null;
    img.src = NO_IMAGE;
  };
  img.src = show.image?.medium || NO_IMAGE;
}

function showMeta(show) {
  const year = show.premiered?.slice(0, 4) || "Year unknown";
  const genres = show.genres?.length ? show.genres.join(", ") : "No genre listed";
  return `${year} · ${show.language || "Language unknown"} · ${genres}`;
}

function cleanText(html) {
  const text = new DOMParser().parseFromString(html || "", "text/html").body.textContent.trim();
  return text || "No summary available.";
}

// Status messages (loading, no results, errors) 
function showStatus(type, message, retry) {
  statusBox.innerHTML = "";
  if (!type) return;

  const box = make("div", `alert alert-${type} d-flex align-items-center gap-2 mb-0`);

  if (type === "info") {
    const spinner = make("span", "spinner-border spinner-border-sm");
    spinner.setAttribute("aria-hidden", "true");
    box.append(spinner);
  }

  box.append(make("span", "", message));

  if (retry) {
    const btn = make("button", "btn btn-sm btn-outline-danger ms-auto", "Try again");
    btn.type = "button";
    btn.addEventListener("click", retry);
    box.append(btn);
  }

  statusBox.append(box);
}

//  Search for shows 
async function searchShows(query) {
  const id = ++state.searchId;
  showStatus("info", `Searching for "${query}"...`);
  $("results-section").hidden = true;

  let data;
  try {
    data = await getJSON(`${API}/search/shows?q=${encodeURIComponent(query)}`);
  } catch (err) {
    if (id === state.searchId) {
      showStatus("danger", `Could not load search results. ${err.message}.`, () => searchShows(query));
    }
    return;
  }

  state.shows = data.map(item => item.show);

  if (!state.shows.length) {
    showStatus("warning", `No shows found for "${query}". Check the spelling or try another title.`);
    return;
  }

  showStatus(null);
  renderResults();
}

// Search result cards 
function renderResults() {
  const list = $("results");
  list.innerHTML = "";

  state.shows.forEach(show => {
    const btn = make("button", "result-btn");
    btn.type = "button";
    btn.setAttribute("aria-pressed", state.show?.id === show.id);
    btn.addEventListener("click", () => selectShow(show));

    const img = make("img");
    img.alt = "";
    setImage(img, show);

    const info = make("span");
    info.append(
      make("span", "result-name", show.name || "Untitled show"),
      make("span", "small text-muted", showMeta(show))
    );

    btn.append(img, info);

    const li = make("li", "col-12 col-md-6 col-lg-4");
    li.append(btn);
    list.append(li);
  });

  $("results-section").hidden = false;
}

// Get episodes for the chosen show (uses the show ID) 
async function selectShow(show) {
  state.show = show;
  state.episodes = [];
  state.season = "all";

  renderResults();
  renderShow();
  $("planner-section").hidden = true;
  showStatus("info", `Loading episodes for ${show.name}...`);
  $("show-title").focus();

  let episodes;
  try {
    episodes = await getJSON(`${API}/shows/${show.id}/episodes`);
  } catch (err) {
    if (state.show.id === show.id) {
      showStatus("danger", `Could not load episodes. ${err.message}.`, () => selectShow(show));
    }
    return;
  }

  if (state.show.id !== show.id) return; // user picked another show

  if (!episodes.length) {
    showStatus("warning", `TVmaze has no episodes listed for ${show.name}.`);
    return;
  }

  state.episodes = episodes;
  showStatus(null);
  fillSeasonSelect();
  $("planner-section").hidden = false;
  updatePlanner();
}

// Show details
function renderShow() {
  const show = state.show;
  const img = $("show-image");
  img.alt = `Poster for ${show.name || "this show"}`;
  setImage(img, show);

  $("show-title").textContent = show.name || "Untitled show";
  $("show-meta").textContent = showMeta(show) + (show.status ? ` · ${show.status}` : "");
  $("show-summary").textContent = cleanText(show.summary);
  $("show-section").hidden = false;
}

// Binge planner (season filter, runtime, days) 
function getSeasons() {
  const counts = {};
  state.episodes.forEach(ep => {
    counts[ep.season] = (counts[ep.season] || 0) + 1;
  });
  return Object.keys(counts)
    .map(Number)
    .sort((a, b) => a - b)
    .map(season => ({ season, count: counts[season] }));
}

function fillSeasonSelect() {
  seasonSelect.innerHTML = '<option value="all">All seasons</option>';
  getSeasons().forEach(s => {
    seasonSelect.add(new Option(`Season ${s.season} (${s.count} episodes)`, s.season));
  });
}

function getRuntime(ep) {
  return ep.runtime || state.show.averageRuntime || state.show.runtime || 0;
}

function formatMinutes(mins) {
  const h = Math.floor(mins / 60);
  return h ? `${h} h ${mins % 60} min` : `${mins} min`;
}

function updatePlanner() {
  const chosen = state.season === "all"
    ? state.episodes
    : state.episodes.filter(ep => ep.season === Number(state.season));

  const totalMins = chosen.reduce((sum, ep) => sum + getRuntime(ep), 0);
  const hours = state.hours > 0 ? state.hours : 1;
  const days = Math.ceil(totalMins / (hours * 60));

  $("stat-episodes").textContent = chosen.length;
  $("stat-runtime").textContent = formatMinutes(totalMins);
  $("stat-days").textContent = `${days} ${days === 1 ? "day" : "days"}`;

  renderEpisodes(chosen);
  drawChart();
}

//  Episode table 
function renderEpisodes(list) {
  const rows = $("episode-rows");
  rows.innerHTML = "";

  list.forEach(ep => {
    const runtime = getRuntime(ep);
    const row = rows.insertRow();
    [
      `S${ep.season}E${ep.number || "?"}`,
      ep.name || "Untitled episode",
      ep.airdate || "Unknown",
      runtime ? `${runtime} min` : "Unknown"
    ].forEach(value => {
      row.insertCell().textContent = value;
    });
  });
}

//  Canvas chart: episodes per season 
function drawChart() {
  const seasons = getSeasons();
  const ctx = chart.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  const width = chart.clientWidth;
  const height = 220;

  chart.width = width * ratio;
  chart.height = height * ratio;
  ctx.scale(ratio, ratio);

  const max = Math.max(...seasons.map(s => s.count), 1);
  const gap = 8;
  const barWidth = Math.max((width - gap * (seasons.length + 1)) / seasons.length, 4);

  ctx.font = "12px sans-serif";
  ctx.textAlign = "center";

  seasons.forEach((s, i) => {
    const barHeight = (s.count / max) * (height - 50);
    const x = gap + i * (barWidth + gap);
    const y = height - 25 - barHeight;
    const active = state.season === "all" || Number(state.season) === s.season;

    ctx.fillStyle = active ? "orangered" : "lightgrey";
    ctx.fillRect(x, y, barWidth, barHeight);

    ctx.fillStyle = "#222";
    ctx.fillText(s.count, x + barWidth / 2, y - 5);
    ctx.fillText(`S${s.season}`, x + barWidth / 2, height - 8);
  });
}

// Search bar Event listeners 
$("search-form").addEventListener("submit", e => {
  e.preventDefault();
  const query = $("search-input").value.trim();

  if (!query) {
    showStatus("warning", "Please type a show title first.");
    $("search-input").focus();
    return;
  }
  searchShows(query);
});

seasonSelect.addEventListener("change", () => {
  state.season = seasonSelect.value;
  updatePlanner();
});

$("hours-input").addEventListener("input", e => {
  state.hours = Number(e.target.value);
  updatePlanner();
});

window.addEventListener("resize", () => {
  if (state.episodes.length) drawChart();
});
