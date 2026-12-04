const API = "https://api.open-meteo.com/v1/forecast";
const GEO = "https://geocoding-api.open-meteo.com/v1/search";
const WIKI = "https://commons.wikimedia.org/w/api.php";

const $ = (id) => document.getElementById(id);
let currentCity = null;
let currentWeather = null;
let map = null;
let mapMarker = null;
let favorites = JSON.parse(localStorage.getItem("weatherWorldFavorites") || "[]");
let compared = [];

const weatherInfo = (code) => {
  if (code === 0) return ["Ясно", "☀️"];
  if ([1, 2].includes(code)) return ["Преимущественно ясно", "🌤️"];
  if (code === 3) return ["Облачно", "☁️"];
  if ([45, 48].includes(code)) return ["Туман", "🌫️"];
  if ([51, 53, 55, 56, 57].includes(code)) return ["Морось", "🌦️"];
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return ["Дождь", "🌧️"];
  if ([71, 73, 75, 77, 85, 86].includes(code)) return ["Снег", "❄️"];
  if ([95, 96, 99].includes(code)) return ["Гроза", "⛈️"];
  return ["Переменная погода", "🌡️"];
};

function setStatus(message, isError = false) {
  $("statusText").textContent = message;
  $("statusText").style.color = isError ? "#cf526b" : "";
}

function countryName(code) {
  try {
    return new Intl.DisplayNames(["ru"], { type: "region" }).of(code) || code || "";
  } catch { return code || ""; }
}

async function searchCity(name) {
  const url = `${GEO}?name=${encodeURIComponent(name)}&count=8&language=ru&format=json`;
  const response = await fetch(url);
  if (!response.ok) throw new Error("Не удалось найти город.");
  const data = await response.json();
  if (!data.results?.length) throw new Error("Город не найден. Проверь название и попробуй ещё раз.");
  return data.results;
}

async function loadWeather(city) {
  setStatus("Загружаем погоду…");
  const params = new URLSearchParams({
    latitude: city.latitude,
    longitude: city.longitude,
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    forecast_days: "5",
    timezone: "auto"
  });
  const response = await fetch(`${API}?${params}`);
  if (!response.ok) throw new Error("Сервис погоды временно недоступен.");
  const data = await response.json();
  currentCity = city;
  currentWeather = data;
  renderWeather(city, data);
  await loadCityPhoto(city);
  updateFavoriteButton();
  renderFavorites();
  updateCompareOptions();
  setStatus("Погода обновлена.");
}

function renderWeather(city, data) {
  const country = countryName(city.country_code);
  const current = data.current;
  const [description, icon] = weatherInfo(current.weather_code);
  $("cityName").textContent = `${city.name}, ${country}`;
  $("photoCityName").textContent = city.name;
  $("photoCountry").textContent = country;
  $("temperature").textContent = Math.round(current.temperature_2m);
  $("weatherDescription").textContent = description;
  $("weatherIcon").textContent = icon;
  $("humidity").textContent = `${current.relative_humidity_2m}%`;
  $("wind").textContent = `${Math.round(current.wind_speed_10m)} км/ч`;
  $("feelsLike").textContent = `${Math.round(current.apparent_temperature)}°C`;
  $("precipitation").textContent = `${current.precipitation} мм`;
  $("localTime").textContent = `Местное время: ${new Date(data.current.time).toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" })}`;
  $("coordinates").textContent = `${Number(city.latitude).toFixed(3)}°, ${Number(city.longitude).toFixed(3)}°`;
  renderForecast(data.daily);
  renderOutfit(current);
  updateMap(city);
}

async function loadCityPhoto(city) {
  const photo = $("cityPhoto");
  photo.style.backgroundImage = "linear-gradient(120deg,#8faecb,#d9e5ef)";
  const searchTerm = `${city.name} ${city.country_code || ""}`;
  try {
    const params = new URLSearchParams({
      action: "query", generator: "search",
      gsrsearch: `filetype:bitmap ${searchTerm} city`,
      gsrnamespace: "6", gsrlimit: "8",
      prop: "imageinfo", iiprop: "url", iiurlwidth: "1400",
      format: "json", origin: "*"
    });
    const response = await fetch(`${WIKI}?${params}`);
    const data = await response.json();
    const pages = Object.values(data.query?.pages || {});
    const usable = pages.find(p => p.imageinfo?.[0]?.thumburl);
    if (usable) photo.style.backgroundImage = `url("${usable.imageinfo[0].thumburl}")`;
  } catch (error) {
    console.warn("Не удалось загрузить фото города:", error);
  }
}

function renderOutfit(current) {
  const temp = current.apparent_temperature;
  const wind = current.wind_speed_10m;
  const rain = current.precipitation;
  let icon, title, text;
  if (temp <= -10) {
    [icon, title, text] = ["🧥", "Очень тепло!", "Надень тёплую зимнюю куртку, шапку, шарф и перчатки. Лучше выбрать утеплённую обувь."];
  } else if (temp <= 0) {
    [icon, title, text] = ["🧣", "Зимняя одежда", "Подойдут тёплая куртка или пальто, свитер, шарф и закрытая обувь."];
  } else if (temp <= 10) {
    [icon, title, text] = ["🧥", "Демисезонная одежда", "Надень куртку или пальто и возьми дополнительный слой одежды."];
  } else if (temp <= 18) {
    [icon, title, text] = ["🧶", "Лёгкий верхний слой", "Подойдут джемпер, худи или лёгкая куртка. Ориентируйся на ветер."];
  } else if (temp <= 25) {
    [icon, title, text] = ["👕", "Комфортная погода", "Выбирай футболку или лёгкую рубашку. На вечер можно взять тонкую кофту."];
  } else {
    [icon, title, text] = ["🧢", "Жаркая погода", "Выбирай лёгкую дышащую одежду, головной убор и не забывай о воде."];
  }
  if (rain > 0.1) text += " Возможны осадки — захвати зонт или дождевик.";
  if (wind >= 25) text += " На улице ветрено, пригодится ветровка.";
  $("outfitIcon").textContent = icon;
  $("outfitTitle").textContent = title;
  $("outfitText").textContent = text;
}

function renderForecast(daily) {
  $("forecastGrid").innerHTML = daily.time.map((date, i) => {
    const [label, icon] = weatherInfo(daily.weather_code[i]);
    const day = new Date(`${date}T12:00:00`).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric" });
    return `<div class="forecast-day">
      <div class="day">${day}</div><div class="icon">${icon}</div>
      <strong>${Math.round(daily.temperature_2m_max[i])}° / ${Math.round(daily.temperature_2m_min[i])}°</strong>
      <small>${label}</small>
    </div>`;
  }).join("");
}

function updateMap(city) {
  const point = [Number(city.latitude), Number(city.longitude)];
  if (!map) {
    map = L.map("map").setView(point, 10);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    mapMarker = L.marker(point).addTo(map);
  } else {
    map.setView(point, 10);
    mapMarker.setLatLng(point);
  }
  mapMarker.bindPopup(`<b>${escapeHtml(city.name)}</b>`).openPopup();
  setTimeout(() => map.invalidateSize(), 100);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
}

function cityKey(city) {
  return `${city.name}|${city.latitude.toFixed(3)}|${city.longitude.toFixed(3)}`;
}

function updateFavoriteButton() {
  if (!currentCity) return;
  const saved = favorites.some(c => c.key === cityKey(currentCity));
  $("favoriteBtn").classList.toggle("active", saved);
  $("favoriteBtn").textContent = saved ? "♥" : "♡";
  $("favoriteBtn").title = saved ? "Удалить из избранного" : "Добавить в избранное";
}

function saveFavorites() {
  localStorage.setItem("weatherWorldFavorites", JSON.stringify(favorites));
  renderFavorites();
  updateCompareOptions();
  updateFavoriteButton();
}

function renderFavorites() {
  const container = $("favoritesGrid");
  if (!favorites.length) {
    container.innerHTML = '<p class="muted">Пока нет избранных городов. Нажми ♡ рядом с названием города.</p>';
    return;
  }
  container.innerHTML = favorites.map(city => `
    <div class="favorite-card">
      <div><strong>${escapeHtml(city.name)}</strong><small>${escapeHtml(countryName(city.country_code))}</small></div>
      <div class="favorite-actions">
        <button class="small-btn" data-open="${escapeHtml(city.key)}" title="Открыть">↗</button>
        <button class="small-btn remove" data-remove="${escapeHtml(city.key)}" title="Удалить">×</button>
      </div>
    </div>`).join("");
  container.querySelectorAll("[data-open]").forEach(btn => btn.addEventListener("click", () => {
    const city = favorites.find(c => c.key === btn.dataset.open);
    if (city) loadWeather(city).catch(showError);
  }));
  container.querySelectorAll("[data-remove]").forEach(btn => btn.addEventListener("click", () => {
    favorites = favorites.filter(c => c.key !== btn.dataset.remove);
    compared = compared.filter(key => key !== btn.dataset.remove);
    saveFavorites();
    renderCompare();
  }));
}

function updateCompareOptions() {
  const select = $("compareSelect");
  const selected = select.value;
  select.innerHTML = '<option value="">Выбери избранный город</option>' +
    favorites.map(c => `<option value="${escapeHtml(c.key)}">${escapeHtml(c.name)}, ${escapeHtml(countryName(c.country_code))}</option>`).join("");
  if (favorites.some(c => c.key === selected)) select.value = selected;
}

async function addComparison() {
  const key = $("compareSelect").value;
  if (!key) return;
  if (compared.includes(key)) return;
  if (compared.length >= 3) {
    setStatus("Можно сравнить максимум 3 города.", true);
    return;
  }
  const city = favorites.find(c => c.key === key);
  if (!city) return;
  try {
    const params = new URLSearchParams({
      latitude: city.latitude, longitude: city.longitude,
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m",
      timezone: "auto"
    });
    const response = await fetch(`${API}?${params}`);
    if (!response.ok) throw new Error("Не удалось загрузить погоду для сравнения.");
    const data = await response.json();
    compared.push(key);
    city.compareWeather = data.current;
    renderCompare();
  } catch (error) { showError(error); }
}

function renderCompare() {
  const container = $("compareGrid");
  const cities = compared.map(key => favorites.find(c => c.key === key)).filter(Boolean);
  if (!cities.length) {
    container.innerHTML = '<p class="muted">Добавь два или больше города, чтобы сравнить погоду.</p>';
    return;
  }
  container.innerHTML = cities.map(city => {
    const w = city.compareWeather;
    if (!w) return "";
    const [desc, icon] = weatherInfo(w.weather_code);
    return `<article class="compare-card">
      <h3>${escapeHtml(city.name)} ${icon}</h3>
      <div class="compare-temp">${Math.round(w.temperature_2m)}°C</div>
      <p>${desc}</p><p>Ощущается: ${Math.round(w.apparent_temperature)}°C</p>
      <p>Влажность: ${w.relative_humidity_2m}%</p><p>Ветер: ${Math.round(w.wind_speed_10m)} км/ч</p>
      <button class="small-btn remove" data-compare-remove="${escapeHtml(city.key)}">Убрать</button>
    </article>`;
  }).join("");
  container.querySelectorAll("[data-compare-remove]").forEach(btn => btn.addEventListener("click", () => {
    compared = compared.filter(key => key !== btn.dataset.compareRemove);
    renderCompare();
  }));
}

function showError(error) {
  console.error(error);
  setStatus(error.message || "Произошла ошибка. Попробуй ещё раз.", true);
}

async function handleSearch(name) {
  try {
    setStatus("Ищем город…");
    const results = await searchCity(name);
    // Берём наиболее подходящий первый результат; если есть несколько одноимённых,
    // можно уточнить запрос, добавив страну.
    await loadWeather(results[0]);
  } catch (error) { showError(error); }
}

$("searchForm").addEventListener("submit", event => {
  event.preventDefault();
  const name = $("cityInput").value.trim();
  if (name) handleSearch(name);
});

$("favoriteBtn").addEventListener("click", () => {
  if (!currentCity) return;
  const key = cityKey(currentCity);
  const exists = favorites.some(c => c.key === key);
  favorites = exists
    ? favorites.filter(c => c.key !== key)
    : [...favorites, { ...currentCity, key }];
  saveFavorites();
});

$("addCompareBtn").addEventListener("click", addComparison);

$("locationBtn").addEventListener("click", () => {
  if (!navigator.geolocation) {
    setStatus("Браузер не поддерживает определение местоположения.", true);
    return;
  }
  setStatus("Определяем твоё местоположение…");
  navigator.geolocation.getCurrentPosition(async position => {
    try {
      const { latitude, longitude } = position.coords;
      const response = await fetch(`${GEO}?latitude=${latitude}&longitude=${longitude}&language=ru&format=json`);
      const data = await response.json();
      const place = data.results?.[0];
      if (!place) throw new Error("Не удалось определить ближайший город.");
      await loadWeather(place);
    } catch (error) { showError(error); }
  }, error => {
    const messages = {
      1: "Доступ к местоположению запрещён. Разреши его в настройках браузера.",
      2: "Не удалось определить местоположение.",
      3: "Время ожидания геолокации истекло."
    };
    setStatus(messages[error.code] || "Ошибка определения местоположения.", true);
  }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
});

renderFavorites();
updateCompareOptions();
handleSearch("Bishkek");
