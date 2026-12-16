// Available Reads for Audible — the Audible port, December 2026.
// Self-contained on purpose: nothing here touches the Goodreads path.
// Extraction strategy follows Library Extension's shipped AudiblePlugin:
// JSON-LD structured data first, DOM selectors as fallback.

var audibleLoaded = false;
var audibleShowFormat = {};
var audibleLastRequest = null;
var audibleStickyMode = null; // 'title' | 'top' — one home per page, no musical chairs

// --- cleaning, verbatim from goodreads_inject.js so searches match her Goodreads banners ---
function cleanTitleForSearch(title) {
	return title.replace(/\(.*\)/, "").replace(/^\s+|\s+$/g, '').replace(/[&|,]/g, ' ').replace(/: .*/, '').replace(/[ ]+/, ' ');
}
function cleanAuthorForSearch(author) {
	return author.replace(/^\s+|\s+$/g, '').replace(/[&|,]/g, ' ').replace(/(?:^|\W)(?:[A-Z]\.)+/g, ' ').replace(/[ ]+/, ' ');
}

// --- extraction: JSON-LD first (the road Library Extension proves), DOM selectors as fallback ---
function extractTitleAuthorFromJsonLd() {
	var scripts = document.querySelectorAll('script[type="application/ld+json"]');
	for (var s = 0; s < scripts.length; s++) {
		var data = null;
		try {
			data = JSON.parse(scripts[s].textContent);
		} catch (e) {
			continue;
		}
		// search the parsed tree for anything with a name and an author
		var found = findBookInJson(data, 0);
		if (found && found.title) {
			return found;
		}
	}
	return null;
}

function findBookInJson(node, depth) {
	if (!node || typeof node !== "object" || depth > 6) {
		return null;
	}
	if (Array.isArray(node)) {
		for (var i = 0; i < node.length; i++) {
			var hit = findBookInJson(node[i], depth + 1);
			if (hit && hit.title) {
				return hit;
			}
		}
		return null;
	}
	if (node.name && node.author) {
		var authorNames = [];
		if (typeof node.author === "string") {
			authorNames.push(node.author);
		} else if (Array.isArray(node.author)) {
			node.author.forEach(function(a) {
				authorNames.push(typeof a === "string" ? a : (a && a.name) || "");
			});
		} else if (node.author && node.author.name) {
			authorNames.push(node.author.name);
		}
		var author = authorNames.filter(function(n) { return n && n.length; }).join(", ");
		if (author) {
			return { title: node.name, author: author };
		}
	}
	for (var key in node) {
		if (Object.prototype.hasOwnProperty.call(node, key)) {
			var hit = findBookInJson(node[key], depth + 1);
			if (hit && hit.title) {
				return hit;
			}
		}
	}
	return null;
}

function extractTitleAuthorFromDom() {
	var titleEl = document.querySelector("h1.product-title") || document.querySelector(".product-title");
	if (!titleEl) {
		return null;
	}
	var title = titleEl.textContent.trim();
	var author = "";
	var authorEls = document.querySelectorAll("a.authorLink");
	if (authorEls && authorEls.length) {
		var names = [];
		authorEls.forEach(function(a) {
			var t = a.textContent.trim();
			if (t && names.indexOf(t) === -1) {
				names.push(t);
			}
		});
		author = names.join(", ");
	}
	if (!author) {
		var authorEl = document.querySelector(".authorLabel a") || document.querySelector("[data-testid='authors'] a");
		if (authorEl) {
			author = authorEl.textContent.trim();
		}
	}
	return { title: title, author: author };
}

// --- banner placeholder + styles (AR classes, same look as her Goodreads banners) ---
function audibleHeader() {
	return audibleShowFormat.linkToOverdriveResults ? "Overdrive" : "Libby";
}

function audibleElVisible(el) {
	return !!(el && el.offsetHeight > 0);
}

function injectAudibleBanner(headerText, bookTitle) {
	// Anchor hunt, 2026-Audible edition, second pass (a friend, after the user's eyes beat the chip):
	// the chip proved the banner was INJECTED while the user's eyes proved it INVISIBLE.
	// Audible keeps hidden SEO copies of the title (invisible h1s) — anchoring next to
	// a ghost hangs the banner inside a display:none subtree. So: anchor only to
	// VISIBLE elements, and the banner verifies its own visibility after hanging.
	// v5.4.3 STICKY MODE: whichever home succeeds first becomes the ONLY home for
	// this page — re-renders re-hang in the same place instead of bouncing.
	if (document.getElementById("AGtable")) {
		return true; // already injected
	}
	var body0 = document.getElementsByTagName('body')[0];
	if (!body0) {
		return false;
	}

	var html = `<div id='AGtable' class='ARAudibleWrap'>
<div class='ARcontainer'>
<b>Availability on ${headerText}:</b>
<div class='ARtable ARAudibleTable' id='AGAVAILAUDIBLE'>
</div>
<a href='#' id='ARshowMoreAudible' class='ARshowMoreInAudible ARhidden'></a>
</div></div>`;

	if (audibleStickyMode === 'top') {
		body0.insertAdjacentHTML("afterbegin", html);
		return !!document.getElementById("AGtable");
	}

	var anchor = null;
	var titleStr = bookTitle ? String(bookTitle).trim() : "";

	if (!anchor) {
		anchor = document.querySelector("h1.product-title") || document.querySelector(".product-title");
		if (anchor && !audibleElVisible(anchor)) anchor = null;
	}
	if (!anchor && titleStr) {
		var h1s = document.querySelectorAll("h1");
		for (var i = 0; i < h1s.length; i++) {
			if (h1s[i].textContent.trim() === titleStr && audibleElVisible(h1s[i])) {
				anchor = h1s[i];
				break;
			}
		}
	}
	if (!anchor && titleStr) {
		// the visible title might not be an h1 at all — find any smallish visible
		// element whose text starts with the title
		var spans = document.querySelectorAll("h1,h2,h3,span,div");
		for (var j = 0; j < spans.length; j++) {
			var el = spans[j];
			if (audibleElVisible(el) && el.textContent.trim().indexOf(titleStr) === 0 && el.children.length < 6) {
				anchor = el;
				break;
			}
		}
	}
	if (!anchor) {
		anchor = document.querySelector("main") || document.querySelector("div#main");
	}

	if (document.getElementById("AGtable")) {
		return true; // already injected
	}

	var body0 = document.getElementsByTagName('body')[0];
	if (!body0) {
		return false;
	}

	body0.insertAdjacentHTML("beforebegin", `<style>
			#AGtable a{text-decoration:none;}
			.ARcontainer {position:relative}
			.AGcol { position:relative}
			.ARAudibleTable { max-width: 700px; margin-top: 8px; }
			div img.AGaudio{margin-left:5px;margin-bottom:1px}
			.AGline{display:none;}
			font:hover hr.AGline{margin-left:5px;border:thin solid #c6c8c9;position:absolute;display:inline}
			.AGtitle{display:none;}
			.ARtable td.ARimg{text-wrap:nowrap;padding:0px;display:block}
			.ARimg { flex: none; }
			.ARrow { display: flex; }
			.flip-vertical {-moz-transform: scaleY(-1);-webkit-transform: scaleY(-1);-o-transform: scaleY(-1);transform: scaleY(-1);-ms-filter: flipv;filter: flipv;}
			.ARshowMoreInAudible { padding:3px; height:auto; }
			.ARhidden { display:none }
			.ARclicked { display:none }
			.ARresultstatus {white-space: nowrap}
			.ARAudioBadge { margin-left: 4px; }
			.ARAudibleTable.AROneLine { white-space: nowrap; overflow:hidden }
			.ARAudibleTable.AROneLine .ARtitle { display: none }
			.ARAudibleTable.AROneLine .ARshowMoreInAudible { display: none }
			.ARsmaller { font-size: 80% }
			.ARFade {
				-webkit-mask-image: linear-gradient(to bottom, black calc(100% - 30px), transparent 100%);
				mask-image: linear-gradient(to bottom, black calc(100% - 30px), transparent 100%);
			  }
			.ARAudibleWrap { font-size: 14px; line-height: 1.5; color: inherit; }
			</style>`);

	var html = `<div id='AGtable' class='ARAudibleWrap'>
<div class='ARcontainer'>
<b>Availability on ${headerText}:</b>
<div class='ARtable ARAudibleTable' id='AGAVAILAUDIBLE'>
</div>
<a href='#' id='ARshowMoreAudible' class='ARshowMoreInAudible ARhidden'></a>
</div></div>`;

	if (!anchor) {
		// nothing to hang beside: top of the page, where nothing hides
		body0.insertAdjacentHTML("afterbegin", html);
		return !!document.getElementById("AGtable");
	}

	anchor.insertAdjacentHTML("afterend", html);

	// SELF-CHECK: if we just hung the banner inside a hidden subtree (the ghost-h1
	// trap), relocate to the top of the page — visible beats pretty.
	var bannerEl = document.getElementById("AGtable");
	if (!bannerEl || !audibleElVisible(bannerEl)) {
		if (bannerEl) bannerEl.remove();
		body0.insertAdjacentHTML("afterbegin", html);
		bannerEl = document.getElementById("AGtable");
	}
	return !!bannerEl;
}

// --- renderer: adapted from goodreads_inject.js parseResultsMessage, same sort scores ---
function audibleInsertRow(imgCol, descCol, sortScore) {
	const table = document.getElementById("AGAVAILAUDIBLE");
	if (!table) {
		return;
	}

	var row = null;
	if (table.children) {
		var i = 0;
		for (i = 0; row = table.children[i]; i++) {
			var rowSortScore = parseFloat(row.getAttribute("ARsortScore"));
			if (sortScore < rowSortScore) {
				break;
			}
		}
	}

	const rowDiv = document.createElement("div");
	rowDiv.classList.add("ARrow");
	table.insertBefore(rowDiv, row);
	rowDiv.setAttribute("ARsortScore", sortScore);

	const imgCell = document.createElement("div");
	imgCell.classList.add("ARimg");
	rowDiv.appendChild(imgCell);

	const descCell = document.createElement("div");
	descCell.classList.add("ARdesc");
	rowDiv.appendChild(descCell);

	imgCell.innerHTML = imgCol;
	descCell.innerHTML = descCol;
}

var audibleNotFoundSources = [];

function audibleHasResultRows() {
	const table = document.getElementById("AGAVAILAUDIBLE");
	if (!table) {
		return false;
	}
	for (var i = 0; i < table.children.length; i++) {
		if (table.children[i].classList.contains("ARrow") && !table.children[i].classList.contains("ARNFrow")) {
			return true;
		}
	}
	return false;
}

// v5.4.3: ONE consolidated not-found row, correctly named, updated in place.
// (The old version hardcoded "at hoopla" and stacked a row per empty library —
// the user's paste caught fourteen of them in a row.)
// v5.5.3: the sweep reports its own health — one small gray line in the banner
function audibleShowSummary(summary) {
	const table = document.getElementById("AGAVAILAUDIBLE");
	if (!table) {
		return;
	}
	let el = document.getElementById("AGhooplaSummary");
	if (!el) {
		el = document.createElement("div");
		el.id = "AGhooplaSummary";
		el.style.cssText = "font-size:11px;opacity:.65;margin-top:4px";
		table.appendChild(el);
	}
	let text = "hoopla: " + summary.success + "/" + summary.total + " libraries answered";
	if (summary.titles) {
		text += " · " + summary.titles + " titles found";
	}
	if (summary.lastFail) {
		text += " · last login: " + (summary.lastFail.httpStatus === 0 ? "NETWORK ERROR" : "HTTP " + summary.lastFail.httpStatus) + (summary.lastFail.tokenStatus ? " (" + summary.lastFail.tokenStatus + ")" : "");
	}
	if (summary.searchFail) {
		text += " · search: " + (summary.searchFail.httpStatus === 0 ? "NETWORK ERROR" : "HTTP " + summary.searchFail.httpStatus) + (summary.searchFail.keys ? " shape[" + summary.searchFail.keys + "]" : "");
	}
	if (summary.aborted) {
		text += " · sweep stopped early";
	}
	text += " · swept in " + summary.seconds + "s";
	el.textContent = text;
}

function audibleHandleNotFound(message) {
	const table = document.getElementById("AGAVAILAUDIBLE");
	if (!table) {
		return;
	}
	const src = message.libraryShortName || "this source";
	if (audibleNotFoundSources.indexOf(src) === -1) {
		audibleNotFoundSources.push(src);
	}

	const existing = document.getElementById("AGnotFoundRow");
	if (audibleShowFormat.hideNotFoundIfOtherResults && audibleHasResultRows()) {
		if (existing) {
			existing.remove();
		}
		return;
	}

	const resultsUrl = (message.searchUrls && message.searchUrls.overdrive) || "https://www.hoopladigital.com/";

	if (existing) {
		const srcEl = existing.querySelector(".ARNFsources");
		if (srcEl) {
			srcEl.textContent = " at " + audibleNotFoundSources.join(", ");
		}
		return;
	}

	const descCol = "<div class=ARdesc><span><font color=gray>not found</font><span class='ARNFsources'> at " + audibleNotFoundSources.join(", ") + "</span></span>" +
		"<br/>&nbsp;&nbsp;<span class='ARsmaller'>Searched for: <a href='" + resultsUrl + "'><i>" + message.searchTitle + "</i> by <i>" + message.searchAuthor + "</i></a></span></div>";

	// build the row manually so it carries the AGnotFoundRow id + ARNFrow marker
	const rowDiv = document.createElement("div");
	rowDiv.classList.add("ARrow", "ARNFrow");
	rowDiv.setAttribute("id", "AGnotFoundRow");
	rowDiv.setAttribute("ARsortScore", "999999999");
	const imgCell = document.createElement("div");
	imgCell.classList.add("ARimg");
	rowDiv.appendChild(imgCell);
	const descCell = document.createElement("div");
	descCell.classList.add("ARdesc");
	descCell.innerHTML = descCol;
	rowDiv.appendChild(descCell);
	table.appendChild(rowDiv);
	audibleApplyLimit();
}

function audibleParseResultsMessage(message) {
	const endOfList = 99999999;
	const requestOrder = endOfList;
	const notFoundOrder = endOfList * 10;
	const resultsUrl = message.searchUrls && message.searchUrls.overdrive ? message.searchUrls.overdrive : "https://www.hoopladigital.com/";

	if (!document.getElementById("AGAVAILAUDIBLE")) {
		return; // banner not on this page
	}

	if (!message.books || message.books.length === 0) {
		audibleHandleNotFound(message);
		return;
	}

	for (const book of message.books) {
		var statusColor = "red";
		var statusText = "error searching";
		var sortScore = endOfList * 100;

		const audioStr = book.isAudio ? "<span class=ARAudioBadge>🎧</span>" : "";

		if (book.alwaysAvailable) {
			statusText = "always available";
			statusColor = "#080";
			sortScore = endOfList * -1;
		} else if (book.totalCopies && book.holds != null && book.holds >= 0) {
			var holdsRatio = ", " + book.holds + "/" + book.totalCopies + " holds";
			var estimateStr = book.estimatedWaitDays;
			if (!estimateStr) {
				estimateStr = "no estimate" + holdsRatio;
				holdsRatio = "";
				sortScore = book.holds * 14 + 10;
			} else {
				if (estimateStr == 1) {
					estimateStr += " day";
				} else {
					estimateStr += " days";
				}
				sortScore = book.estimatedWaitDays + 10;
			}
			if (!message.showHoldsRatio) {
				holdsRatio = "";
			}
			statusColor = "#C80";
			statusText = estimateStr + holdsRatio;
		} else if (book.holds && isNaN(book.holds)) {
			statusColor = "#C80";
			statusText = "place hold";
			sortScore = requestOrder;
		} else if (book.availableCopies > 0) {
			statusColor = "#080";
			statusText = book.availableCopies + " available";
			sortScore = book.availableCopies * -1;
		}

		var imgCol = "";
		if (book.imgUrl) {
			imgCol = "<a href='" + resultsUrl + "'><img style='max-width:none' src='" + book.imgUrl + "' height=20px></a>";
		}

		const titleAndAuthor = audibleShowFormat.oneLine ? "" : "<br/><span class='ARtitle'>" + audioStr + book.title + " by " + book.author + "</span>";
		const inlineAudio = audibleShowFormat.oneLine ? audioStr : "";

		const descCol = "<div class=ARdesc><span class=ARresultstatus><a href='" + resultsUrl + "'><font color='" + statusColor + "'>" + inlineAudio + statusText + "</font></a>" +
			" at " + message.libraryShortName + "</span>" +
			titleAndAuthor + "</div>";

		audibleInsertRow(imgCol, descCol, sortScore);
	}

	audibleApplyLimit();
}

// --- main ---
function injectAvailableReadsAudible() {
	if (audibleLoaded) {
		return;
	}
	// only product pages — the place where the buy decision happens
	if (!location.pathname || location.pathname.indexOf("/pd/") !== 0) {
		return;
	}

	chrome.storage.sync.get(null, function(obj) {
		audibleShowFormat = obj["showFormat"] || {};

		const fromJson = extractTitleAuthorFromJsonLd();
		const fromDom = extractTitleAuthorFromDom();
		const title = (fromJson && fromJson.title) || (fromDom && fromDom.title);
		const author = (fromJson && fromJson.author) || (fromDom && fromDom.author);
		if (!title) {
			return; // retries will come (flag stays unset until success)
		}

		const headerText = audibleHeader();
		if (!injectAudibleBanner(headerText, title)) {
			return; // page still rendering; retry path below keeps trying
		}
		audibleLoaded = true; // success — stop retrying
		audibleNotFoundSources = []; // fresh table, fresh not-found ledger
		wireShowMoreAudible();
		if (audibleShowFormat.oneLine) {
			const tableDiv = document.getElementById("AGAVAILAUDIBLE");
			if (tableDiv) {
				tableDiv.classList.add("AROneLine");
			}
		}

		// request cooldown: a re-hung banner (watchman) doesn't re-sweep all 130
		// libraries — the sweep already in flight keeps filling the new table,
		// because responses render by table ID, not by table instance.
		var now = Date.now();
		if (audibleLastRequest && audibleLastRequest.title === title && (now - audibleLastRequest.time) < 90000) {
			return; // banner re-hung; in-flight results will land in it
		}
		audibleLastRequest = { title: title, time: now };
		chrome.runtime.sendMessage({
			type: "FROM_AG_PAGE",
			id: "AUDIBLE",
			title: cleanTitleForSearch(title),
			author: cleanAuthorForSearch(author || "")
		});
	});
}

window.addEventListener("load", injectAvailableReadsAudible);
// retries: Audible renders late and SPA-navigates; the flag only sets on SUCCESS now
setTimeout(injectAvailableReadsAudible, 2000);
setTimeout(injectAvailableReadsAudible, 5000);
setTimeout(injectAvailableReadsAudible, 10000);
// THE WATCHMAN (v5.4.1): Audible re-renders product pages after load (ratings,
// recommendations, price refreshes) and wipes injected nodes. The chip proved the
// banner was INJECTED and then the user's screenshot proved it GONE — the page
// redecorated around it. So the banner posts a watchman: every 4 seconds, if we're
// on a product page and the banner is missing from the DOM, re-hang it. Audible
// never gets the last word on where our banner lives.
setInterval(function() {
	if (!location.pathname || location.pathname.indexOf("/pd/") !== 0) {
		return;
	}
	if (!document.getElementById("AGtable")) {
		audibleLoaded = false;
		injectAvailableReadsAudible();
	}
}, 4000);

chrome.runtime.onMessage.addListener(function(message, sender, sendResponse) {
	if (message && message.type === "FROM_AG_EXTENSIONAUDIBLE") {
		if (message.hooplaSummary) {
			audibleShowSummary(message.hooplaSummary);
		} else {
			audibleParseResultsMessage(message);
		}
	}
});

// --- tidy-banner cap (v5.4.0): 62 inline rows is a lot; show the best, hide the rest ---
var audibleExpanded = false;
var AUDIBLE_DEFAULT_LIMIT = 8;

function audibleLimit() {
	var n = parseInt(audibleShowFormat.limitResultCount, 10);
	return (n > 0) ? n : AUDIBLE_DEFAULT_LIMIT;
}

function audibleApplyLimit() {
	if (audibleExpanded) {
		return;
	}
	var table = document.getElementById("AGAVAILAUDIBLE");
	var link = document.getElementById("ARshowMoreAudible");
	if (!table || !link) {
		return;
	}
	var limit = audibleLimit();
	var hidden = 0;
	for (var i = 0; i < table.children.length; i++) {
		if (i >= limit) {
			table.children[i].classList.add("ARhidden");
			hidden++;
		} else {
			table.children[i].classList.remove("ARhidden");
		}
	}
	if (hidden > 0) {
		link.textContent = "show " + hidden + " more";
		link.classList.remove("ARhidden");
		table.classList.add("ARFade");
	} else {
		link.classList.add("ARhidden");
		table.classList.remove("ARFade");
	}
}

function wireShowMoreAudible() {
	var link = document.getElementById("ARshowMoreAudible");
	if (link && !link.dataset.wired) {
		link.dataset.wired = "1";
		link.addEventListener("click", function(e) {
			e.preventDefault();
			audibleExpanded = true;
			var table = document.getElementById("AGAVAILAUDIBLE");
			if (table) {
				for (var i = 0; i < table.children.length; i++) {
					table.children[i].classList.remove("ARhidden");
				}
				table.classList.remove("ARFade");
			}
			link.classList.add("ARhidden");
		});
	}
}
