"use strict";

// ---------------------------------------------------------------------------
// Konfiguration
// ---------------------------------------------------------------------------

// Gesamtzeitraum: Start inklusive (07.09.2026), Ende exklusiv (01.05.2027),
// sodass der 30.04.2027 vollstaendig im Zeitraum liegt. Monate sind 0-basiert.
// Der Zeitraum ist wegen des verkuerzten Schuljahres (RDP) kuerzer als das reguelaere Schuljahr.
var RANGE_START = new Date(2026, 8, 7, 0, 0, 0, 0);
var RANGE_END = new Date(2027, 4, 1, 0, 0, 0, 0);

// Schulfreie Zeiten Niederoesterreich 2026/27 (beide Grenzen inklusive, Format JJJJ-MM-TT).
// Wochenenden muessen nicht eingetragen werden, sie zaehlen ohnehin nie als Schultag.
var FREE_PERIODS = [
    { from: "2026-10-26", to: "2026-10-26", label: "Nationalfeiertag" },
    { from: "2026-10-27", to: "2026-10-31", label: "Herbstferien" },
    { from: "2026-11-02", to: "2026-11-02", label: "Allerseelen" },
    { from: "2026-11-15", to: "2026-11-15", label: "Landespatron Hl. Leopold" },
    { from: "2026-12-08", to: "2026-12-08", label: "Mariä Empfängnis" },
    { from: "2026-12-24", to: "2027-01-06", label: "Weihnachtsferien (inkl. Hl. Drei Könige)" },
    { from: "2027-02-01", to: "2027-02-06", label: "Semesterferien Niederösterreich" },
    { from: "2027-03-20", to: "2027-03-29", label: "Osterferien (inkl. Ostermontag)" }
];

// Schulautonome Tage sind pro Schule verschieden und daher nicht vorbelegt.
// Beispiel: { from: "2026-12-07", to: "2026-12-07", label: "Schulautonomer Tag" }
var SCHOOL_AUTONOMOUS_DAYS = [];

// Dauer eines Sprungs der Figur in Millisekunden.
var HOP_DURATION_MS = 800;

// Verzoegerung vor dem Sprung, damit die Figur kurz auf dem Startpunkt sichtbar ist.
var HOP_DELAY_MS = 400;

var MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;
var WEEKDAY_LABELS = ["Mo", "Di", "Mi", "Do", "Fr"];
var TRACK_PREFIXES = ["total", "month", "week"];
var THEME_STORAGE_KEY = "schultage-theme";

// ---------------------------------------------------------------------------
// Datumshilfen
// ---------------------------------------------------------------------------

// Wandelt JJJJ-MM-TT in ein lokales Datum um (ohne Zeitzonenverschiebung).
function parseIsoDate(text) {
    var parts = text.split("-");
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 0, 0, 0, 0);
}

// Liefert das Datum um die angegebene Anzahl Tage verschoben (Uhrzeit 00:00).
function addDays(date, days) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 0, 0, 0, 0);
}

// Liefert den Tagesanfang (00:00) eines Datums.
function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

// Liefert einen sortierbaren Schluessel JJJJ-MM-TT.
function toKey(date) {
    var month = String(date.getMonth() + 1);
    var day = String(date.getDate());
    if (month.length < 2) {
        month = "0" + month;
    }
    if (day.length < 2) {
        day = "0" + day;
    }
    return date.getFullYear() + "-" + month + "-" + day;
}

// Begrenzt einen Wert auf das Intervall [min, max].
function clamp(value, min, max) {
    if (value < min) {
        return min;
    }
    if (value > max) {
        return max;
    }
    return value;
}

// Prueft, ob das Datum ein Wochentag (Montag bis Freitag) ist.
function isWeekday(date) {
    var day = date.getDay();
    return day !== 0 && day !== 6;
}

// Liefert die Spalte (0 = Montag bis 4 = Freitag) eines Wochentags.
function getWeekdayColumn(date) {
    return (date.getDay() + 6) % 7;
}

// Liefert Montag 00:00 der Woche, in der das Datum liegt.
function getWeekStart(date) {
    return addDays(date, -getWeekdayColumn(date));
}

// Formatiert ein Datum als TT.MM.JJJJ.
function formatDate(date) {
    return date.toLocaleDateString("de-DE", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
    });
}

// Formatiert ein Datum mit Wochentag, z. B. "Mo., 07.09.2026".
function formatDateWithWeekday(date) {
    return date.toLocaleDateString("de-DE", {
        weekday: "short",
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
    });
}

// Formatiert den Monatsnamen mit Jahr, z. B. "September 2026".
function formatMonthTitle(date) {
    return date.toLocaleDateString("de-DE", {
        month: "long",
        year: "numeric"
    });
}

// ---------------------------------------------------------------------------
// Tage und Schultage
// ---------------------------------------------------------------------------

// Erzeugt ein Objekt, dessen Schluessel alle schulfreien Tage der Konfiguration sind.
function buildFreeDayLookup() {
    var lookup = {};
    var periods = FREE_PERIODS.concat(SCHOOL_AUTONOMOUS_DAYS);

    periods.forEach(function (period) {
        var current = parseIsoDate(period.from);
        var last = parseIsoDate(period.to);
        while (current.getTime() <= last.getTime()) {
            lookup[toKey(current)] = period.label;
            current = addDays(current, 1);
        }
    });

    return lookup;
}

// Liefert alle Wochentage (Montag bis Freitag) im Gesamtzeitraum aufsteigend sortiert.
// freeLabel ist null bei Schultagen und sonst der Name des schulfreien Tages.
function buildWeekdayCells() {
    var freeDays = buildFreeDayLookup();
    var cells = [];
    var current = startOfDay(RANGE_START);

    while (current.getTime() < RANGE_END.getTime()) {
        if (isWeekday(current)) {
            var label = freeDays[toKey(current)];
            cells.push({
                date: current,
                freeLabel: label === undefined ? null : label
            });
        }
        current = addDays(current, 1);
    }

    return cells;
}

// Liefert nur die Schultage einer Zellenliste.
function getSchoolDays(cells) {
    return cells.filter(function (cell) {
        return cell.freeLabel === null;
    });
}

// Liefert alle Zellen, die im Kalendermonat des Referenzdatums liegen.
function getMonthCells(cells, reference) {
    return cells.filter(function (cell) {
        return cell.date.getFullYear() === reference.getFullYear() && cell.date.getMonth() === reference.getMonth();
    });
}

// Liefert alle Zellen der Kalenderwoche (Montag bis Sonntag) des Referenzdatums.
function getWeekCells(cells, reference) {
    var weekStart = getWeekStart(reference).getTime();
    var weekEnd = addDays(getWeekStart(reference), 7).getTime();
    return cells.filter(function (cell) {
        return cell.date.getTime() >= weekStart && cell.date.getTime() < weekEnd;
    });
}

// Berechnet den Stand fuer eine Liste von Schultagen.
// passed: Anzahl der Schultage bis einschliesslich heute.
// figureIndex: Index des Schultag-Punktes, auf dem die Figur steht.
function calculateState(schoolDays, today) {
    var todayKey = toKey(today);
    var passed = 0;
    var isSchoolToday = false;

    schoolDays.forEach(function (cell) {
        var key = toKey(cell.date);
        if (key <= todayKey) {
            passed += 1;
        }
        if (key === todayKey) {
            isSchoolToday = true;
        }
    });

    return {
        total: schoolDays.length,
        passed: passed,
        remaining: schoolDays.length - passed,
        isSchoolToday: isSchoolToday,
        figureIndex: passed > 0 ? passed - 1 : 0
    };
}

// Liefert den Zustand eines Schultag-Punktes: "done", "today" oder "future".
function getDotState(index, state) {
    if (index < state.passed - 1) {
        return "done";
    }
    if (index === state.passed - 1) {
        return state.isSchoolToday ? "today" : "done";
    }
    return "future";
}

// ---------------------------------------------------------------------------
// Texte
// ---------------------------------------------------------------------------

// Beschreibt die verbleibenden Schultage als Text.
function formatRemaining(state) {
    if (state.total === 0) {
        return "";
    }
    if (state.remaining === 0) {
        return "Keine weiteren Schultage";
    }
    if (state.remaining === 1) {
        return "Noch 1 Schultag";
    }
    return "Noch " + state.remaining + " Schultage";
}

// Beschreibt den heutigen Tag im Kontext der Liste.
function formatStatus(schoolDays, state) {
    if (state.total === 0) {
        return "Keine Schultage";
    }
    if (state.passed === 0) {
        return "Beginnt am " + formatDate(schoolDays[0].date);
    }
    if (state.isSchoolToday) {
        if (state.remaining === 0) {
            return "Heute ist der letzte Schultag";
        }
        return "Heute ist Schultag " + state.passed;
    }
    if (state.remaining === 0) {
        return "Alle Schultage geschafft";
    }
    return "Heute schulfrei";
}

// ---------------------------------------------------------------------------
// Figur
// ---------------------------------------------------------------------------

// Liefert das Element der huepfenden Figur (Schueler mit Rucksack).
// Die Konturfarbe kommt ueber CSS-Klassen, damit sie zum Theme passt.
function createFigureElement() {
    var figure = document.createElement("div");
    figure.className = "figure";
    figure.setAttribute("aria-hidden", "true");
    figure.innerHTML =
        '<svg viewBox="0 0 36 40" xmlns="http://www.w3.org/2000/svg" focusable="false">' +
        '<rect class="f-line" x="4" y="19" width="10" height="13" rx="3" fill="#f59e0b" stroke-width="2"/>' +
        '<rect class="f-line" x="11" y="19" width="16" height="14" rx="6" fill="#4338ca" stroke-width="2"/>' +
        '<rect class="f-solid" x="12" y="32" width="5" height="6" rx="2"/>' +
        '<rect class="f-solid" x="20" y="32" width="5" height="6" rx="2"/>' +
        '<circle class="f-line" cx="19" cy="12" r="10" fill="#fde68a" stroke-width="2"/>' +
        '<circle class="f-solid-dark" cx="15.5" cy="11" r="1.7"/>' +
        '<circle class="f-solid-dark" cx="22.5" cy="11" r="1.7"/>' +
        '<path class="f-solid-dark-stroke" d="M15 15.5 Q19 19 23 15.5" fill="none" stroke-width="1.8" stroke-linecap="round"/>' +
        "</svg>";
    return figure;
}

// Liefert die obere linke Position der Figur, sodass sie auf dem Punkt mit dem Index steht.
function getFigurePosition(track, index) {
    var dot = track.dots[index];
    var figureWidth = track.figure.offsetWidth;
    var figureHeight = track.figure.offsetHeight;

    return {
        x: dot.offsetLeft + dot.offsetWidth / 2 - figureWidth / 2,
        y: dot.offsetTop + dot.offsetHeight * 0.1 - figureHeight
    };
}

// Erzeugt den CSS-Transform-Wert fuer eine Position.
function toTranslate(x, y) {
    return "translate(" + x + "px, " + y + "px)";
}

// Setzt die Figur ohne Animation auf einen Punkt.
function placeFigure(track, index) {
    if (track.dots.length === 0) {
        track.figure.style.display = "none";
        return;
    }
    track.figure.style.display = "";
    var position = getFigurePosition(track, index);
    track.figure.style.transform = toTranslate(position.x, position.y);
}

// Laesst die Figur im Bogen von einem Punkt zum naechsten springen.
function hopFigure(track, fromIndex, toIndex) {
    var from = getFigurePosition(track, fromIndex);
    var to = getFigurePosition(track, toIndex);
    var peakHeight = track.figure.offsetHeight * 0.7;
    var peakY = Math.min(from.y, to.y) - peakHeight;
    var middleX = (from.x + to.x) / 2;

    track.figure.style.transform = toTranslate(to.x, to.y);

    if (typeof track.figure.animate !== "function") {
        return;
    }

    track.figure.animate(
        [
            { transform: toTranslate(from.x, from.y), easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" },
            { transform: toTranslate(middleX, peakY), easing: "cubic-bezier(0.6, 0, 0.8, 0.4)", offset: 0.5 },
            { transform: toTranslate(to.x, to.y) }
        ],
        {
            duration: HOP_DURATION_MS,
            delay: HOP_DELAY_MS,
            fill: "backwards"
        }
    );
}

// Prueft, ob der Nutzer reduzierte Bewegung bevorzugt.
function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// ---------------------------------------------------------------------------
// Darstellung
// ---------------------------------------------------------------------------

// Erzeugt den Zustand einer Bahn (Track) fuer das Praefix total, month oder week.
function createTrack(prefix) {
    return {
        prefix: prefix,
        element: document.getElementById(prefix + "-track"),
        groupByMonth: prefix === "total",
        figure: null,
        dots: [],
        listKey: "",
        figureIndex: -1
    };
}

// Teilt die Zellen in Bloecke auf: je Monat ein Block oder alles in einem Block.
function groupCells(cells, byMonth) {
    var groups = [];
    var currentKey = "";

    cells.forEach(function (cell) {
        var key = byMonth ? cell.date.getFullYear() + "-" + cell.date.getMonth() : "alle";
        if (key !== currentKey) {
            groups.push({
                title: byMonth ? formatMonthTitle(cell.date) : "",
                firstWeekStart: getWeekStart(cell.date),
                cells: []
            });
            currentKey = key;
        }
        groups[groups.length - 1].cells.push(cell);
    });

    return groups;
}

// Erzeugt einen Block (Monat) mit Wochentags-Kopfzeile und Raster Montag bis Freitag.
// Jede Woche bildet eine Zeile, jeder Wochentag eine feste Spalte.
function createBlockElement(group, track, counter, state) {
    var block = document.createElement("div");
    block.className = "block";

    if (group.title !== "") {
        var title = document.createElement("h3");
        title.className = "block__title";
        title.textContent = group.title;
        block.appendChild(title);
    }

    var grid = document.createElement("div");
    grid.className = "block__grid";

    WEEKDAY_LABELS.forEach(function (label, column) {
        var heading = document.createElement("span");
        heading.className = "block__weekday";
        heading.textContent = label;
        heading.style.gridColumn = String(column + 1);
        heading.style.gridRow = "1";
        grid.appendChild(heading);
    });

    group.cells.forEach(function (cell) {
        var dot = document.createElement("span");
        var weekOffset = Math.round((getWeekStart(cell.date).getTime() - group.firstWeekStart.getTime()) / MS_PER_WEEK);

        dot.style.gridColumn = String(getWeekdayColumn(cell.date) + 1);
        dot.style.gridRow = String(weekOffset + 2);

        if (cell.freeLabel === null) {
            dot.className = "dot dot--" + getDotState(counter.index, state);
            dot.title = formatDateWithWeekday(cell.date);
            track.dots.push(dot);
            counter.index += 1;
        } else {
            dot.className = "dot dot--free";
            dot.title = formatDateWithWeekday(cell.date) + " - " + cell.freeLabel;
        }

        grid.appendChild(dot);
    });

    block.appendChild(grid);
    return block;
}

// Baut die Bahn neu auf und animiert bei Bedarf den Sprung der Figur.
function renderTrack(track, cells, state) {
    var schoolDays = getSchoolDays(cells);
    var listKey = cells.length > 0 ? toKey(cells[0].date) + "#" + cells.length : "leer";
    var isSameList = track.listKey === listKey;
    var previousIndex = isSameList ? track.figureIndex : state.figureIndex - 1;
    var counter = { index: 0 };

    track.element.innerHTML = "";
    track.dots = [];

    groupCells(cells, track.groupByMonth).forEach(function (group) {
        track.element.appendChild(createBlockElement(group, track, counter, state));
    });

    track.figure = createFigureElement();
    track.element.appendChild(track.figure);

    if (schoolDays.length === 0) {
        placeFigure(track, 0);
        track.listKey = listKey;
        track.figureIndex = -1;
        return;
    }

    var shouldHop = previousIndex >= 0 && previousIndex !== state.figureIndex && !prefersReducedMotion();

    if (shouldHop) {
        hopFigure(track, previousIndex, state.figureIndex);
    } else {
        placeFigure(track, state.figureIndex);
    }

    track.listKey = listKey;
    track.figureIndex = state.figureIndex;
}

// Aktualisiert Zaehler, Beschriftungen und Barrierefreiheits-Attribute einer Karte.
function renderCardTexts(track, schoolDays, state) {
    var prefix = track.prefix;

    document.getElementById(prefix + "-count").textContent = state.passed + " / " + state.total;
    document.getElementById(prefix + "-status").textContent = formatStatus(schoolDays, state);
    document.getElementById(prefix + "-remaining").textContent = formatRemaining(state);

    if (schoolDays.length > 0) {
        document.getElementById(prefix + "-range").textContent =
            formatDate(schoolDays[0].date) + " - " + formatDate(schoolDays[schoolDays.length - 1].date);
    } else {
        document.getElementById(prefix + "-range").textContent = "";
    }

    track.element.setAttribute("aria-valuemax", String(state.total));
    track.element.setAttribute("aria-valuenow", String(state.passed));
    track.element.setAttribute("aria-valuetext", state.passed + " von " + state.total + " Schultagen");
}

// Zaehlt die Wochentage (Montag bis Freitag) einer Periode, die im Gesamtzeitraum liegen.
function countWeekdaysInRange(period) {
    var count = 0;
    var current = parseIsoDate(period.from);
    var last = parseIsoDate(period.to);

    while (current.getTime() <= last.getTime()) {
        var inRange = current.getTime() >= RANGE_START.getTime() && current.getTime() < RANGE_END.getTime();
        if (inRange && isWeekday(current)) {
            count += 1;
        }
        current = addDays(current, 1);
    }

    return count;
}

// Fuellt die Liste der nicht gezaehlten Tage im Footer.
function renderFreeList() {
    var list = document.getElementById("free-list");
    var periods = FREE_PERIODS.concat(SCHOOL_AUTONOMOUS_DAYS);

    list.innerHTML = "";

    periods.forEach(function (period) {
        var item = document.createElement("li");
        var from = parseIsoDate(period.from);
        var to = parseIsoDate(period.to);
        var weekdays = countWeekdaysInRange(period);
        var dateText = period.from === period.to ? formatDate(from) : formatDate(from) + " - " + formatDate(to);
        var suffix = weekdays === 0 ? "fällt auf ein Wochenende" : weekdays + (weekdays === 1 ? " Schultag entfällt" : " Schultage entfallen");

        item.textContent = period.label + ": " + dateText + " (" + suffix + ")";
        list.appendChild(item);
    });
}

// ---------------------------------------------------------------------------
// Theme (Hell/Dunkel)
// ---------------------------------------------------------------------------

// Liest das aktuell gesetzte Theme vom html-Element.
function getCurrentTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

// Setzt das Theme, aktualisiert den Umschalter und speichert die Wahl.
function applyTheme(theme, shouldStore) {
    var button = document.getElementById("theme-toggle");

    document.documentElement.setAttribute("data-theme", theme);
    button.textContent = theme === "dark" ? "Heller Modus" : "Dunkler Modus";
    button.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");

    if (shouldStore) {
        try {
            window.localStorage.setItem(THEME_STORAGE_KEY, theme);
        } catch (error) {
            // Speichern nicht moeglich (z. B. privater Modus), die Wahl gilt dann nur fuer diese Sitzung.
        }
    }
}

// Verbindet den Umschalter mit dem Theme.
function initTheme() {
    applyTheme(getCurrentTheme(), false);

    document.getElementById("theme-toggle").addEventListener("click", function () {
        applyTheme(getCurrentTheme() === "dark" ? "light" : "dark", true);
    });
}

// ---------------------------------------------------------------------------
// Hauptroutine
// ---------------------------------------------------------------------------

var allCells = buildWeekdayCells();
var tracks = {};
var lastDayKey = "";

TRACK_PREFIXES.forEach(function (prefix) {
    tracks[prefix] = createTrack(prefix);
});

// Berechnet alle Bahnen neu und zeichnet sie.
function renderAll(now) {
    var today = startOfDay(now);

    // Referenzdatum innerhalb des Gesamtzeitraums, damit Wochen- und Monatskarte
    // vor Beginn bzw. nach Ende sinnvolle Werte anzeigen.
    var reference = new Date(clamp(
        today.getTime(),
        RANGE_START.getTime(),
        RANGE_END.getTime() - 1
    ));

    var cellsByPrefix = {
        total: allCells,
        month: getMonthCells(allCells, reference),
        week: getWeekCells(allCells, reference)
    };

    TRACK_PREFIXES.forEach(function (prefix) {
        var cells = cellsByPrefix[prefix];
        var schoolDays = getSchoolDays(cells);
        var state = calculateState(schoolDays, today);
        renderTrack(tracks[prefix], cells, state);
        renderCardTexts(tracks[prefix], schoolDays, state);
    });
}

// Aktualisiert die Uhr jede Sekunde und zeichnet die Bahnen nur bei Tageswechsel neu.
function update() {
    var now = new Date();
    var dayKey = toKey(now);

    document.getElementById("clock").textContent = now.toLocaleString("de-DE");

    if (dayKey !== lastDayKey) {
        lastDayKey = dayKey;
        renderAll(now);
    }
}

// Positioniert die Figuren nach einer Groessenaenderung neu (ohne Animation).
var resizePending = false;
function handleResize() {
    if (resizePending) {
        return;
    }
    resizePending = true;
    window.requestAnimationFrame(function () {
        resizePending = false;
        TRACK_PREFIXES.forEach(function (prefix) {
            var track = tracks[prefix];
            if (track.dots.length > 0 && track.figureIndex >= 0) {
                placeFigure(track, track.figureIndex);
            }
        });
    });
}

document.getElementById("range-label").textContent =
    formatDate(RANGE_START) + " bis " + formatDate(addDays(RANGE_END, -1)) + " - nur Schultage in Niederösterreich";

initTheme();
renderFreeList();
update();
setInterval(update, 1000);
window.addEventListener("resize", handleResize);
