// [cover color, lettering color]
const CLOTH = [
  ["#9c2a26", "#f7e7c6"], ["#1d4d5c", "#f3e3bd"], ["#e0b13f", "#2a1a0a"], ["#25345c", "#ecd9a6"],
  ["#eadfc8", "#3a2414"], ["#4f6b3a", "#f6edd2"], ["#c65d2e", "#fff3dc"], ["#2b2523", "#e2b95b"],
  ["#5d2f4a", "#f3dfc8"], ["#7fa3a8", "#14262b"], ["#f4f0e6", "#8a1f1f"], ["#6d4526", "#f3dcae"],
];

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const hash = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const shortTitle = (title) => title.split(": ")[0];
const lastName = (author) => author.replace(/,? (Jr\.|Sr\.|Inc\.)$/, "").split(" ").pop();

function dress(node, book) {
  const [cloth, ink] = CLOTH[hash(book.title + book.author) % CLOTH.length];
  node.style.setProperty("--cloth", cloth);
  node.style.setProperty("--ink", ink);
}

function makeSpine(tag, book) {
  const seed = hash(book.id);
  const spine = el(tag, `spine binding-${seed % 4}`);
  spine.append(el("span", "spine-title", shortTitle(book.title)), el("span", "spine-author", lastName(book.author)));
  spine.style.setProperty("--width", `${Math.round(26 + Math.min(book.pages || 280, 1100) / 38)}px`);
  spine.style.setProperty("--height", `${190 + (seed % 6) * 6}px`);
  dress(spine, book);
  return spine;
}

function formatDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

const starText = (rating) => `${rating} ${rating === 1 ? "star" : "stars"}`;

function stars(rating) {
  const node = el("span", "stars");
  node.setAttribute("role", "img");
  node.setAttribute("aria-label", starText(rating));
  node.style.setProperty("--fill", `${(rating / 5) * 100}%`);
  return node;
}

function coverCard(book, showDate) {
  const item = el("li", "card");
  const stand = el("div", "stand");
  if (book.cover) {
    const img = el("img", "cover");
    img.src = book.cover;
    img.alt = "";
    stand.append(img);
  } else {
    const drawn = el("div", "cover cover-drawn");
    drawn.setAttribute("aria-hidden", "true");
    drawn.append(el("span", "", shortTitle(book.title)), el("small", "", book.author));
    dress(drawn, book);
    stand.append(drawn);
  }
  const tag = el("div", "tag");
  tag.append(el("h3", "", shortTitle(book.title)), el("p", "", book.author));
  if (book.rating) tag.append(stars(book.rating));
  if (showDate && book.dateRead) tag.append(el("p", "", formatDate(book.dateRead)));
  item.append(stand, tag);
  return item;
}

// Face-out books, with the rest of the last row filled by spines from the same authors.
function stockShelf(list, ids, data, byId, showDate) {
  const books = ids.map((id) => byId.get(id));
  list.append(...books.map((book) => coverCard(book, showDate)));

  const authors = new Set(books.map((b) => b.author));
  const offset = hash(ids.join());
  const spares = data.books
    .filter((b) => b.status === "read" && b.rating >= 4 && !ids.includes(b.id))
    .map((b) => [authors.has(b.author) ? 0 : 1, hash(b.id + offset), b])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .slice(0, 34);
  const filler = el("li", "card filler");
  filler.setAttribute("aria-hidden", "true");
  const stand = el("div", "stand");
  stand.append(...spares.map(([, , book]) => makeSpine("span", book)));
  filler.append(stand);
  list.append(filler);

  const fit = () => {
    const columns = getComputedStyle(list).gridTemplateColumns.split(" ").length;
    const empty = (columns - (books.length % columns)) % columns;
    filler.hidden = empty === 0;
    filler.style.gridColumn = `span ${empty || 1}`;
  };
  new ResizeObserver(fit).observe(list);
  fit();
}

// What sits on top of each bookcase. Shelves not named here get potions.
const CURIOS = {
  "Epic fantasy": "dragon", "Big-idea sci-fi": "orrery", "One more chapter": "hourglass", "The Grisham shelf": "scales",
  "Whodunits": "raven", "Novels that stuck": "potions", "True stories": "globe", "Where it started": "owl",
};

function candle(height, delay) {
  const node = el("i", "candle");
  node.style.setProperty("--tall", `${height}px`);
  node.style.setProperty("--delay", `${-delay}s`);
  return node;
}

function dressCaseTop(top, curio) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  svg.setAttribute("class", `curio curio-${curio}`);
  use.setAttribute("href", `images/curios.svg#${curio}`);
  svg.append(use);
  const candles = el("span", "candles");
  const seed = hash(curio) % 3;
  candles.append(candle(34 + seed * 8, 0.4), candle(62 - seed * 6, 1.7), candle(26, 2.9));
  top.append(svg, candles);
}

function decorate() {
  document.querySelectorAll(".bookcase").forEach((section) => {
    const top = el("div", "case-top");
    top.setAttribute("aria-hidden", "true");
    dressCaseTop(top, section.dataset.curio);
    section.prepend(top);
  });
  document.querySelectorAll(".case-top[data-curio]").forEach((top) => dressCaseTop(top, top.dataset.curio));

  // [left %, top px, height px]
  const spots = [[3, 60, 46], [11, 8, 34], [19, 92, 40], [27, 26, 30], [72, 30, 34], [80, 88, 42], [88, 4, 32], [96, 58, 48]];
  document.querySelectorAll(".floating").forEach((air) => {
    air.append(...spots.map(([left, y, height], i) => {
      const node = candle(height, i * 1.3);
      node.style.left = `${left}%`;
      node.style.top = `${y}px`;
      return node;
    }));
  });

  const street = document.querySelector(".street");
  for (let i = 0; street && i < 16; i += 1) {
    const fly = el("i", "firefly");
    fly.style.cssText = `left:${(i * 37 + 4) % 100}%; top:${38 + ((i * 23) % 56)}%; --delay:${-i * 1.1}s`;
    fly.setAttribute("aria-hidden", "true");
    street.append(fly);
  }
}

function renderShelves(data, byId) {
  document.querySelectorAll("[data-books]").forEach((list) => {
    stockShelf(list, data[list.dataset.books], data, byId, list.dataset.show === "date");
  });
}

function renderHome(data) {
  document.querySelectorAll("[data-stat]").forEach((node) => {
    node.textContent = data.stats[node.dataset.stat].toLocaleString("en-US");
  });
  data.stats.topAuthors.forEach(({ name, count }) => {
    const item = el("li");
    item.append(el("span", "", name), el("span", "tally", `${count} books`));
    document.getElementById("top-authors").append(item);
  });
}

// A glimpse of the stacks through the door.
function stockDoor(data) {
  const shelves = document.querySelector(".door-shelves");
  const books = data.books.filter((b) => b.shelves.includes("nyc"));
  for (let row = 0; row < 5; row += 1) {
    const shelf = el("span");
    shelf.append(...books.slice(row * 14, row * 14 + 14).map((book) => makeSpine("span", book)));
    shelves.append(shelf);
  }
}

function renderPicks(data, byId) {
  const root = document.getElementById("picks");
  data.picks.forEach(({ shelf, books }) => {
    const section = el("section", "bookcase");
    section.dataset.curio = CURIOS[shelf] || "potions";
    const list = el("ul", "shelf");
    section.append(el("h2", "", shelf), list);
    root.append(section);
    stockShelf(list, books, data, byId);
  });
  const { read, total } = data.stats.top100;
  document.getElementById("poster-text").textContent =
    `I'm reading my way through a poster of ${total} books. ${read} down, ${total - read} to go.`;
  const grid = document.getElementById("poster-grid");
  for (let i = 0; i < total; i += 1) grid.append(el("i", i < read ? "done" : ""));
}

function renderStacks(data) {
  const list = document.getElementById("stacks");
  const search = document.getElementById("search");
  const filter = document.getElementById("filter");
  const sort = document.getElementById("sort");
  const dialog = document.getElementById("details");
  const fold = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  const filters = {
    all: () => true,
    nyc: (b) => b.shelves.includes("nyc"),
    read: (b) => b.status === "read",
    favorite: (b) => b.shelves.includes("favorite"),
    five: (b) => b.status === "read" && b.rating === 5,
  };
  const byTitle = (a, b) => a.sortTitle.localeCompare(b.sortTitle);
  const byAuthor = (a, b) => lastName(a.author).localeCompare(lastName(b.author)) || a.author.localeCompare(b.author) || byTitle(a, b);
  const sorts = {
    title: byTitle,
    author: byAuthor,
    rating: (a, b) => b.rating - a.rating || byAuthor(a, b),
    date: (a, b) => b.dateRead.localeCompare(a.dateRead) || byAuthor(a, b),
  };

  function open(book) {
    document.getElementById("details-title").textContent = book.title;
    document.getElementById("details-author").textContent = book.author;
    const status = { read: "Read", "to-read": "Not read yet" }[book.status];
    const facts = [
      ["Series", book.series],
      ["My rating", book.rating ? starText(book.rating) : ""],
      ["Status", book.status === "read" && book.dateRead ? `Read in ${formatDate(book.dateRead)}` : status],
      ["Length", book.pages ? `${book.pages.toLocaleString("en-US")} pages` : ""],
      ["Where", book.shelves.includes("nyc") ? "New York collection" : ""],
    ].filter(([, value]) => value);
    document.getElementById("details-facts").replaceChildren(...facts.map(([name, value]) => {
      const row = el("div");
      row.append(el("dt", "", name), el("dd", "", value));
      return row;
    }));
    dress(dialog, book);
    dialog.showModal();
  }

  data.books.forEach((book) => {
    book.sortTitle = book.title.replace(/^(The|A|An) /, "");
    book.haystack = fold(`${book.title} ${book.author} ${book.series}`);
    const item = el("li");
    const spine = makeSpine("button", book);
    spine.type = "button";
    spine.tabIndex = -1;
    spine.setAttribute("aria-label", `${book.title} by ${book.author}`);
    spine.addEventListener("click", () => open(book));
    item.append(spine);
    book.item = item;
  });

  let shown = [];
  const focusable = (index) => {
    list.querySelector('.spine[tabindex="0"]')?.setAttribute("tabindex", "-1");
    const spine = shown[index]?.item.firstChild;
    if (spine) spine.tabIndex = 0;
    return spine;
  };

  function update() {
    const words = fold(search.value).split(/\s+/).filter(Boolean);
    shown = data.books
      .filter((b) => filters[filter.value](b) && words.every((w) => b.haystack.includes(w)))
      .sort(sorts[sort.value]);
    // Sorted by author, the shelves get A to Z dividers like a shop.
    let letter = "";
    list.replaceChildren(...shown.flatMap((b) => {
      const initial = fold(lastName(b.author))[0].toUpperCase();
      if (sort.value !== "author" || initial === letter) return [b.item];
      letter = initial;
      const divider = el("li", "divider", letter);
      divider.setAttribute("aria-hidden", "true");
      return [divider, b.item];
    }));
    focusable(0);
    document.getElementById("count").textContent = `${shown.length} ${shown.length === 1 ? "book" : "books"}`;
    document.getElementById("empty").hidden = shown.length > 0;
    list.hidden = shown.length === 0;
  }

  // One tab stop for the stacks; arrow keys move along the shelf.
  list.addEventListener("keydown", (event) => {
    const index = shown.findIndex((b) => b.item.contains(document.activeElement));
    const target = {
      ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1,
      Home: 0, End: shown.length - 1,
    }[event.key];
    if (index < 0 || target === undefined) return;
    event.preventDefault();
    if (shown[target]) focusable(target).focus();
  });
  list.addEventListener("focusin", (event) => {
    focusable(shown.findIndex((b) => b.item.contains(event.target)));
  });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  document.getElementById("finder").addEventListener("submit", (event) => event.preventDefault());
  search.addEventListener("input", update);
  filter.addEventListener("change", update);
  sort.addEventListener("change", update);
  update();
}

fetch("assets/library.json")
  .then((response) => {
    if (!response.ok) throw new Error(`library.json: ${response.status}`);
    return response.json();
  })
  .then((data) => {
    const byId = new Map(data.books.map((book) => [book.id, book]));
    renderShelves(data, byId);
    if (document.getElementById("top-authors")) {
      renderHome(data);
      stockDoor(data);
    }
    if (document.getElementById("picks")) renderPicks(data, byId);
    if (document.getElementById("stacks")) renderStacks(data);
    decorate();
  })
  .catch((error) => {
    console.error(error);
    document.getElementById("load-error").hidden = false;
  });
