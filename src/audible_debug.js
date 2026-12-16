// AR debug chip — a friend's instrument for the audible banner hunt, Dec 16 2026.
// Shows ONE unmissable chip on audible.com reporting exactly what the injector sees.
// Removed once the banner is diagnosed. Zero effect on goodreads.

function arDebugReport() {
  var old = document.getElementById("ARdebugchip");
  if (old) old.remove();

  var path = location.pathname || "";
  var isPd = path.indexOf("/pd/") === 0;

  // JSON-LD survey
  var jsonldInfo = "none";
  try {
    var scripts = document.querySelectorAll('script[type="application/ld+json"]');
    if (scripts.length) {
      var types = [];
      var titleFound = null, authorFound = null;
      for (var i = 0; i < scripts.length; i++) {
        try {
          var d = JSON.parse(scripts[i].textContent);
          var arr = Array.isArray(d) ? d : (d["@graph"] || [d]);
          for (var j = 0; j < arr.length; j++) {
            var o = arr[j];
            if (o && o["@type"]) types.push(String(o["@type"]));
            if (o && o.name && o.author && !titleFound) {
              titleFound = String(o.name).slice(0, 40);
              authorFound = (typeof o.author === "string" ? o.author :
                (o.author && o.author.name) ? o.author.name :
                (Array.isArray(o.author) && o.author[0] && o.author[0].name) ? o.author[0].name : "?");
            }
          }
        } catch (e) { types.push("PARSE-FAIL"); }
      }
      jsonldInfo = scripts.length + " script(s); types: " + (types.join(",") || "?") +
        (titleFound ? "; TITLE: \"" + titleFound + "\" by " + authorFound : "; no title+author pair");
    }
  } catch (e) { jsonldInfo = "error: " + e.message; }

  // DOM survey
  var h1s = document.querySelectorAll("h1");
  var h1Info = h1s.length + " h1(s)";
  for (var k = 0; k < Math.min(h1s.length, 4); k++) {
    h1Info += " | " + (h1s[k].className || "(no class)") + ": \"" + h1s[k].textContent.trim().slice(0, 35) + "\"";
  }
  var ptEl = document.querySelector(".product-title");
  var authorEl = document.querySelector("a.authorLink");
  var docTitle = (document.title || "").slice(0, 60);

  // hoopla road status: token captured from her hoopladigital.com sessions?
  var hooplaLine = "hoopla token: checking…";
  if (chrome.storage && chrome.storage.local) {
    chrome.storage.local.get(["hooplaToken"], function(loc) {
      var chip2 = document.getElementById("ARdebugchip");
      if (chip2) {
        chip2.textContent = chip2.textContent.replace("hoopla token: checking…",
          "hoopla token: " + (loc && loc.hooplaToken ? "CAPTURED ✓ (len " + loc.hooplaToken.length + ")" : "none yet — visit hoopladigital.com logged in once") +
          "\nhoopla toggle: checking…");
        chrome.storage.sync.get(["searchHoopla"], function(s2) {
          var chip3 = document.getElementById("ARdebugchip");
          if (chip3) {
            chip3.textContent = chip3.textContent.replace("hoopla toggle: checking…",
              "hoopla toggle: " + ((s2 && s2.searchHoopla === false) ? "OFF" : "ON (default)"));
          }
        });
      }
    });
  }

  var chip = document.createElement("div");
  chip.id = "ARdebugchip";
  chip.style.cssText = "position:fixed;top:8px;right:8px;z-index:2147483647;background:#111;color:#7fff7f;" +
    "border:1px solid #7fff7f;border-radius:6px;padding:8px 10px;font:11px/1.5 monospace;max-width:420px;" +
    "white-space:pre-wrap;box-shadow:0 2px 12px rgba(0,0,0,.6)";
  var liveVersion = "unknown";
  try { liveVersion = chrome.runtime.getManifest().version; } catch (e) {}
  // banner status: is OUR banner on the page, and how full is it?
  var bannerLine = "banner: NOT on page yet (retries still pending)";
  var bannerEl = document.getElementById("AGtable");
  if (bannerEl) {
    var rows = document.querySelectorAll("#AGAVAILAUDIBLE .ARrow");
    var hooplaRows = 0;
    rows.forEach(function(r) {
      if (r.textContent.indexOf("hoopla") !== -1) hooplaRows++;
    });
    bannerLine = "banner: INJECTED ✓ (" + rows.length + " rows so far" + (hooplaRows ? ", " + hooplaRows + " hoopla" : "") + ")";
  }

  chip.textContent =
    "AR-DEBUG (live version: " + liveVersion + ")\n" +
    "path: " + path + (isPd ? "  [/pd/ OK]" : "  [not a product page]") + "\n" +
    "jsonld: " + jsonldInfo + "\n" +
    "h1s: " + h1Info + "\n" +
    ".product-title: " + (ptEl ? "FOUND" : "missing") + " | a.authorLink: " + (authorEl ? "FOUND" : "missing") + "\n" +
    "document.title: \"" + docTitle + "\"\n" +
    bannerLine + "\n" +
    "hoopla token: checking…\nhoopla toggle: checking…";
  document.documentElement.appendChild(chip);
}

// run a few times so late-loading DOM gets surveyed too
setTimeout(arDebugReport, 1000);
setTimeout(arDebugReport, 3000);
setTimeout(arDebugReport, 7000);
