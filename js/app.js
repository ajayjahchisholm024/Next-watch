const API = "https://api.tvmaze.com";
const NO_IMAGE = "img/no-image.svg";

const state = {
  shows: [],
  selectedShow: null,
  episodes: [],
  season: "all",
  hoursPerDay: 2,
  searchCount: 0,
  retry: null
};

const searchForm = document.getElementById("search-form");
const searchInput = document.getElementById("search-input");
const statusBox = document.getElementById("status");
const resultsSection = document.getElementById("results-section");
const resultsList = document.getElementById("results");
const showSection = document.getElementById("show-section");
const plannerSection = document.getElementById("planner-section");
const seasonSelect = document.getElementById("season-select");
const hoursInput = document.getElementById("hours-input");
const chart = document.getElementById("season-chart");
const chartText = document.getElementById("chart-text");
const episodeRows = document.getElementById("episode-rows");

async function getJSON(url) {
  let res;
  try {
    res = await fetch(url);
  } catch (err) {
    throw new Error("Network error, check your internet connection");
  }
  if (!res.ok) {
    throw new Error("Server answered with status " + res.status);
  }
  return res.json();
}

function showStatus(type, message, retryFn) {
  statusBox.innerHTML = "";
  if (!type) return;

  const box = document.createElement("div");
  box.className = "alert alert-" + type + " d-flex align-items-center gap-2 mb-0";

  if (type === "info") {
    const spinner = document.createElement("span");
    spinner.className = "spinner-border spinner-border-sm";
    spinner.setAttribute("aria-hidden", "true");
    box.appendChild(spinner);
  }

  const text = document.createElement("span");
  text.textContent = message;
  box.appendChild(text);

  if (retryFn) {
    state.retry = retryFn;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-sm btn-outline-danger ms-auto";
    btn.textContent = "Try again";
    btn.addEventListener("click", () => state.retry());
    box.appendChild(btn);
  }

  statusBox.appendChild(box);
}

function cleanText(html) {
  if (!html) return "No summary available.";
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc.body.textContent.trim() || "No summary available.";
}

function getYear(show) {
  return show.premiered ? show.premiered.slice(0, 4) : "Year unknown";
}

function getImage(show) {
  return show.image && show.image.medium ? show.image.medium : NO_IMAGE;
}

function showMeta(show) {
  const genres = show.genres && show.genres.length ? show.genres.join(", ") : "No genre listed";
  return getYear(show) + " · " + (show.language || "Language unknown") + " · " + genres;
}

// Step 1: search shows
async function searchShows(query) {
  const myCount = ++state.searchCount;
  showStatus("info", "Searching for \"" + query + "\"...");
  resultsSection.hidden = true;

  try {
    const data = await getJSON(API + "/search/shows?q=" + encodeURIComponent(query));
    if (myCount !== state.searchCount) return; // an older search finished late

    state.shows = data.map(item => item.show);

    if (state.shows.length === 0) {
      showStatus("warning", "No shows found for \"" + query + "\". Check the spelling or try another title.");
      return;
    }

    showStatus(null);
    renderResults();
  } catch (err) {
    if (myCount !== state.searchCount) return;
    showStatus("danger", "Could not load search results. " + err.message + ".", () => searchShows(query));
  }
}

function renderResults() {
  resultsList.innerHTML = "";

  state.shows.forEach(show => {
    const li = document.createElement("li");
    li.className = "col-12 col-md-6 col-lg-4";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "result-btn";
    btn.setAttribute("aria-pressed", state.selectedShow && state.selectedShow.id === show.id ? "true" : "false");

    const img = document.createElement("img");
    img.src = getImage(show);
    img.alt = "";
    img.onerror = () => { img.src = NO_IMAGE; };

    const info = document.createElement("span");
    const name = document.createElement("span");
    name.className = "result-name";
    name.textContent = show.name || "Untitled show";
    const meta = document.createElement("span");
    meta.className = "small text-muted";
    meta.textContent = showMeta(show);
    info.append(name, meta);

    btn.append(img, info);
    btn.addEventListener("click", () => selectShow(show));

    li.appendChild(btn);
    resultsList.appendChild(li);
  });

  resultsSection.hidden = false;
}

// Step 2: use the show ID to get episodes
async function selectShow(show) {
  state.selectedShow = show;
  state.episodes = [];
  state.season = "all";

  renderResults();
  renderShow();
  plannerSection.hidden = true;
  showStatus("info", "Loading episodes for " + show.name + "...");
  document.getElementById("show-title").focus();

  try {
    const episodes = await getJSON(API + "/shows/" + show.id + "/episodes");
    if (!state.selectedShow || state.selectedShow.id !== show.id) return; // user picked another show

    state.episodes = episodes;

    if (episodes.length === 0) {
      showStatus("warning", "TVmaze has no episodes listed for " + show.name + ".");
      return;
    }

    showStatus(null);
    fillSeasonSelect();
    plannerSection.hidden = false;
    updatePlanner();
  } catch (err) {
    if (!state.selectedShow || state.selectedShow.id !== show.id) return;
    showStatus("danger", "Could not load episodes. " + err.message + ".", () => selectShow(show));
  }
}

function renderShow() {
  const show = state.selectedShow;
  const img = document.getElementById("show-image");
  img.src = getImage(show);
  img.alt = "Poster for " + (show.name || "this show");
  img.onerror = () => { img.src = NO_IMAGE; };

  document.getElementById("show-title").textContent = show.name || "Untitled show";
  const status = show.status ? " · " + show.status : "";
  document.getElementById("show-meta").textContent = showMeta(show) + status;
  document.getElementById("show-summary").textContent = cleanText(show.summary);
  showSection.hidden = false;
}

function getSeasons() {
  const counts = {};
  state.episodes.forEach(ep => {
    counts[ep.season] = (counts[ep.season] || 0) + 1;
  });
  return Object.keys(counts).map(Number).sort((a, b) => a - b).map(s => ({ season: s, count: counts[s] }));
}

function fillSeasonSelect() {
  seasonSelect.innerHTML = "";
  const all = document.createElement("option");
  all.value = "all";
  all.textContent = "All seasons";
  seasonSelect.appendChild(all);

  getSeasons().forEach(s => {
    const opt = document.createElement("option");
    opt.value = s.season;
    opt.textContent = "Season " + s.season + " (" + s.count + " episodes)";
    seasonSelect.appendChild(opt);
  });

  seasonSelect.value = "all";
}

// Step 3: the feature - filter by season and work out runtime + days
function getRuntime(ep) {
  return ep.runtime || state.selectedShow.averageRuntime || state.selectedShow.runtime || 0;
}

function formatMinutes(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? h + " h " + m + " min" : m + " min";
}

function updatePlanner() {
  const chosen = state.season === "all"
    ? state.episodes
    : state.episodes.filter(ep => ep.season === Number(state.season));

  const totalMins = chosen.reduce((sum, ep) => sum + getRuntime(ep), 0);
  const hours = state.hoursPerDay > 0 ? state.hoursPerDay : 1;
  const days = Math.ceil(totalMins / (hours * 60));

  document.getElementById("stat-episodes").textContent = chosen.length;
  document.getElementById("stat-runtime").textContent = formatMinutes(totalMins);
  document.getElementById("stat-days").textContent = days + (days === 1 ? " day" : " days");

  renderEpisodes(chosen);
  drawChart();
}

function renderEpisodes(list) {
  episodeRows.innerHTML = "";
  list.forEach(ep => {
    const row = document.createElement("tr");
    const cells = [
      "S" + ep.season + "E" + (ep.number || "?"),
      ep.name || "Untitled episode",
      ep.airdate || "Unknown",
      getRuntime(ep) ? getRuntime(ep) + " min" : "Unknown"
    ];
    cells.forEach(value => {
      const td = document.createElement("td");
      td.textContent = value;
      row.appendChild(td);
    });
    episodeRows.appendChild(row);
  });
}

// Canvas chart: episodes per season, selected season highlighted
function drawChart() {
  const seasons = getSeasons();
  const ctx = chart.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  const width = chart.clientWidth;
  const height = 220;

  chart.width = width * ratio;
  chart.height = height * ratio;
  ctx.scale(ratio, ratio);
  ctx.clearRect(0, 0, width, height);

  const max = Math.max(...seasons.map(s => s.count), 1);
  const gap = 8;
  const barWidth = Math.max((width - gap * (seasons.length + 1)) / seasons.length, 4);
  const chartHeight = height - 50;

  ctx.font = "12px sans-serif";
  ctx.textAlign = "center";

  seasons.forEach((s, i) => {
    const barHeight = (s.count / max) * chartHeight;
    const x = gap + i * (barWidth + gap);
    const y = height - 25 - barHeight;
    const active = state.season === "all" || Number(state.season) === s.season;

    ctx.fillStyle = active ? "#3b1f6e" : "#cfc6e0";
    ctx.fillRect(x, y, barWidth, barHeight);

    ctx.fillStyle = "#222";
    ctx.fillText(s.count, x + barWidth / 2, y - 5);
    ctx.fillText("S" + s.season, x + barWidth / 2, height - 8);
  });

  chartText.innerHTML = "";
  seasons.forEach(s => {
    const li = document.createElement("li");
    li.textContent = "Season " + s.season + ": " + s.count + " episodes";
    if (Number(state.season) === s.season) li.className = "active";
    chartText.appendChild(li);
  });
}

searchForm.addEventListener("submit", e => {
  e.preventDefault();
  const query = searchInput.value.trim();
  if (!query) {
    showStatus("warning", "Please type a show title first.");
    searchInput.focus();
    return;
  }
  searchShows(query);
});

seasonSelect.addEventListener("change", () => {
  state.season = seasonSelect.value;
  updatePlanner();
});

hoursInput.addEventListener("input", () => {
  state.hoursPerDay = Number(hoursInput.value);
  updatePlanner();
});

document.getElementById("planner-form").addEventListener("submit", e => e.preventDefault());

window.addEventListener("resize", () => {
  if (state.episodes.length) drawChart();
});
