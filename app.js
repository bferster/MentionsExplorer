import { MatchEngine } from './match.js';
import { buildNameFrequencies } from './normalize.js';

const URL = `${window.location.origin}/api`; // API URL (routed via reverse proxy on server or local dev proxy)
const JWT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYXV0aGVudGljYXRlZF91c2VyIiwiZXhwIjoxODA5MDMwNTQ0fQ.Odb66wuCHtVpGTT-ANI2Pgp5Cn9xEGndtSecu5boHzg"; // JWT Token
const HEADERS = { "Content-Type": "application/json", "Authorization": `Bearer ${JWT}` }; // Headers

const SOURCES = [                                                                  // Available data sources
	{ id: "ALB_CN_1870",  label: "Census 1870" },
	{ id: "ALB_CN_1880",  label: "Census 1880" },
	{ id: "ALB_FG",       label: "Find a Grave" },
	{ id: "ALB_FL_1865",  label: "Freedmans List" },
	{ id: "ALB_VR_1715",  label: "Vital Records" },
	{ id: "ALB_FBR_1800", label: "Free Black Register" },
	{ id: "ALB_SS_1850",  label: "Slave Schedule 1850" },
	{ id: "ALB_SS_1860",  label: "Slave Schedule 1860" },
	{ id: "ALB_CH_1851",  label: "Church Records" }
];
var app = null;

class App {
	constructor() {
		app = this;
		this.mentions = [];                                                      // Mentions list
		this.assertions = [];                                                    // Assertions list
		this.mentionsLoaded = false;                                             // Mentions loaded flag
		this.assertionsLoaded = false;                                           // Assertions loaded flag
		this.mentionsLoading = false;                                            // Mentions loading flag
		this.assertionsLoading = false;                                          // Assertions loading flag

		// Tiered results
		this.tier1 = [];                                                         // Tier 1 matches
		this.tier2 = [];                                                         // Tier 2 matches
		this.tier3 = [];                                                         // Tier 3 matches
		this.currentTab = 1;                                                     // Active tab index
		this.searchIndex = -1;                                                   // Search match index
		this.searchTerm = "";                                                    // Search term string
		this.sourceFilter = new Set(SOURCES.map(s => s.id));                     // All sources selected by default

		this.matchOptions = {                                                    // Matching options
			felengi: true,
			exactName: true,
			nysiis: true,
			nickname: true,
			soundex: false,
			occupation: true,
			gender: true,
			race: true,
			head: true,
			spouse: true,
			child: true,
			parent: true,
			household: true, birthYearLimit: "any"
		};

		this.InitEventListeners();                                             // Init UI handlers
	}

	InitEventListeners()                                                       // BIND UI EVENTS
	{
		$("#el-st-mentions").on("click", async () => {                             // ON MENTIONS CLICK
			if (this.mentionsLoading || this.mentionsLoaded) return;           // Skip if loading/loaded
			this.mentionsLoading = true;                                         // Set loading flag
			try {
				await this.FetchTable("mentions", "#el-st-mentions");           // Fetch table
			} catch (e) {
				this.mentionsLoading = false;                                    // Clear loading flag
				console.error("Mentions failed", e);                            // Log error
			}
		});

		$("#el-st-assertions").on("click", async () => {                           // ON ASSERTIONS CLICK
			if (this.assertionsLoading || this.assertionsLoaded) return;         // Skip if loading/loaded
			this.assertionsLoading = true;                                       // Set loading flag
			try {
				await this.FetchTable("assertions", "#el-st-assertions");       // Fetch table
			} catch (e) {
				this.assertionsLoading = false;                                  // Clear loading flag
				console.error("Assertions failed", e);                          // Log error
			}
		});

		$("#el-btn-options").on("click", () => {                                  // ON OPTIONS CLICK
			$("#chk-opt-felengi").prop("checked", this.matchOptions.felengi);
			$("#chk-opt-exactname").prop("checked", this.matchOptions.exactName);
			$("#chk-opt-nysiis").prop("checked", this.matchOptions.nysiis);
			$("#chk-opt-nickname").prop("checked", this.matchOptions.nickname);
			$("#chk-opt-soundex").prop("checked", this.matchOptions.soundex);
			$("#chk-opt-occupation").prop("checked", this.matchOptions.occupation);
			$("#chk-opt-gender").prop("checked", this.matchOptions.gender);
			$("#chk-opt-race").prop("checked", this.matchOptions.race);
			$("#chk-opt-head").prop("checked", this.matchOptions.head);
			$("#chk-opt-spouse").prop("checked", this.matchOptions.spouse);
			$("#chk-opt-child").prop("checked", this.matchOptions.child);
			$("#chk-opt-parent").prop("checked", this.matchOptions.parent);
			$("#chk-opt-household").prop("checked", this.matchOptions.household);
			$(`input[name="rad-opt-by"][value="${this.matchOptions.birthYearLimit}"]`).prop("checked", true);
			$("#el-options-modal").css("display", "flex");                      // Show modal
		});

		$("#el-options-close, #el-options-cancel").on("click", () => {            // CLOSE/CANCEL CLICK
			$("#el-options-modal").hide();                                     // Hide modal
		});

		$("#el-options-modal").on("click", (e) => {                               // MODAL BACKGROUND CLICK
			if (e.target === e.currentTarget) $("#el-options-modal").hide();   // Hide modal
		});

		$("#el-options-toggle-all").on("click", () => {                           // TOGGLE ALL CLICK
			let $chks = $("#el-options-modal input[type='checkbox']");            // Get checkboxes
			let all = $chks.filter(":checked").length === $chks.length;           // All checked state
			$chks.prop("checked", !all);                                         // Toggle checks
			$chks.trigger("change");                                           // Propagate change
		});

		$("#el-options-modal input").on("change", (e) => {                         // SET MATCH OPTION IF CLICKED
			let $el = $(e.currentTarget);                                         // Get changed input
			let id = $el.attr("id");                                              // Get id
			if (id) {
				let key = id.replace("chk-opt-", "");                              // Parse option key
				if (key == "exactname") key = "exactName";                         // Map camelCase key
				this.matchOptions[key] = $el.is(":checked");                      // Set match option val
			} else if ($el.attr("name") == "rad-opt-by") {                        // Birth year limit radio
				this.matchOptions.birthYearLimit = $el.val();                     // Set birth option val
			}
		});

		$("#el-options-save").on("click", () => {                                 // SAVE OPTIONS CLICK
			this.matchOptions.felengi = $("#chk-opt-felengi").is(":checked");
			this.matchOptions.exactName = $("#chk-opt-exactname").is(":checked");
			this.matchOptions.nysiis = $("#chk-opt-nysiis").is(":checked");
			this.matchOptions.nickname = $("#chk-opt-nickname").is(":checked");
			this.matchOptions.soundex = $("#chk-opt-soundex").is(":checked");
			this.matchOptions.occupation = $("#chk-opt-occupation").is(":checked");
			this.matchOptions.gender = $("#chk-opt-gender").is(":checked");
			this.matchOptions.race = $("#chk-opt-race").is(":checked");
			this.matchOptions.head = $("#chk-opt-head").is(":checked");
			this.matchOptions.spouse = $("#chk-opt-spouse").is(":checked");
			this.matchOptions.child = $("#chk-opt-child").is(":checked");
			this.matchOptions.parent = $("#chk-opt-parent").is(":checked");
			this.matchOptions.household = $("#chk-opt-household").is(":checked");
			this.matchOptions.birthYearLimit = $('input[name="rad-opt-by"]:checked').val();
			$("#el-options-modal").hide();                                     // Hide modal
		});

		$("#el-btn-run").on("click", async () => {                                 // ON START CLICK
			await this.RunMatching();                                          // Run matching engine
		});

		$("#el-btn-sources").on("click", () => {                                    // ON SOURCES CLICK
			$("#el-sources-modal .src-chk").each((_, el) => {                   // Sync checkboxes to state
				$(el).prop("checked", this.sourceFilter.has($(el).val()));     // Set checked state
			});
			$("#el-sources-modal").css("display", "flex");                      // Show modal
		});

		$("#el-sources-close, #el-sources-cancel").on("click", () => {             // SOURCE CLOSE/CANCEL
			$("#el-sources-modal").hide();                                     // Hide modal
		});

		$("#el-sources-modal").on("click", (e) => {                                // SOURCE MODAL BG CLICK
			if (e.target === e.currentTarget) $("#el-sources-modal").hide();   // Hide if bg clicked
		});

		$("#el-sources-toggle-all").on("click", () => {                           // TOGGLE ALL CLICK
			let $chks = $("#el-sources-modal .src-chk");                          // Get checkboxes
			let all = $chks.filter(":checked").length === $chks.length;           // All checked state
			$chks.prop("checked", !all);                                         // Toggle checks
			$chks.trigger("change");                                           // Propagate change
		});

		$("#el-sources-save").on("click", () => {                                  // SOURCE APPLY CLICK
			this.sourceFilter = new Set();                                     // Reset filter set
			$("#el-sources-modal .src-chk:checked").each((_, el) => {         // Loop checked
				this.sourceFilter.add($(el).val());                            // Add source to set
			});
			let n = this.sourceFilter.size;                                    // Count selected
			let lbl = n === SOURCES.length ? "All Sources" : `${n} Source${n===1?"":"s"}`; // Build label
			$("#el-btn-sources").text(`Source Filter: ${lbl}`);                // Update button label
			$("#el-sources-modal").hide();                                     // Hide modal
		});

		$(document).on("click", ".match-item", (e) => {                            // ON MATCH CLICK
			$(".match-item").removeClass("active-match").css("background-color", ""); // Reset other active highlights
			$(e.currentTarget).addClass("active-match").css("background-color", "#eff6ff"); // Set current highlight
			let $item = $(e.currentTarget);                                      // Clicked item
			let id1 = $item.data("id1");                                         // ID 1
			let id2 = $item.data("id2");                                         // ID 2
			let m1 = this.mentions.find(m => m.mention_id === id1);                  // Find mention 1
			let m2 = this.mentions.find(m => m.mention_id === id2);                  // Find mention 2
			if (!m1 || !m2) return;                                            // Check nulls

			$("#el-context-panel").removeClass("hidden");                      // Show context panel
			$("#el-ctx-head-top").text(`${m1.full_name} vs ${m2.full_name} Context`); // Context heading

			let html = `
				<div style="margin-bottom:12px;">
					<strong>Mention 1 Narrative:</strong>
					<p style="margin:4px 0 12px 0; font-style:italic;">${m1.narrative || "(No narrative available)"}</p>
				</div>
				<div>
					<strong>Mention 2 Narrative:</strong>
					<p style="margin:4px 0 0 0; font-style:italic;">${m2.narrative || "(No narrative available)"}</p>
				</div>
			`;
			$("#el-context-view").html(html);                                  // Set context view HTML
		});

		$(document).on("click", ".mention-id-link", (e) => {                       // ON MENTION ID CLICK
			e.stopPropagation();                                                 // Stop event bubble
			$(".match-item .rec").css("background-color", "");                   // Reset inner highlight
			$(e.currentTarget).closest(".rec").css("background-color", "#dbeafe"); // Set inner highlight
			
			let $item = $(e.currentTarget).closest(".match-item");               // Parent item
			let isM1 = $(e.currentTarget).closest(".rec").index() === 0;         // Check if M1 or M2
			let id1 = $item.data("id1");                                         // ID 1
			let id2 = $item.data("id2");                                         // ID 2
			
			let m = isM1 ? this.mentions.find(x => x.mention_id === id1) : this.mentions.find(x => x.mention_id === id2);
			if (!m) return;                                                      // Check nulls

			$("#el-context-panel").removeClass("hidden");                        // Show context panel
			$("#el-ctx-head-top").text(`Context for: ${m.full_name || "Mention"}`); // Context heading
			
			let jsonStr = JSON.stringify(m, null, 2).replace(/\n/g, "<br>").replace(/ /g, "&nbsp;"); // Format JSON

			let html = `
				<div style="margin-bottom:12px;">
					<strong>Narrative:</strong>
					<p style="margin:4px 0 12px 0; font-style:italic;">${m.narrative || "(No narrative available)"}</p>
					<strong>Raw Data:</strong>
					<div style="font-family:monospace; font-size:0.85em; background:#f8fafc; padding:10px; border:1px solid #e2e8f0; border-radius:4px; max-height:300px; overflow-y:auto; margin-top:8px;">
						${jsonStr}
					</div>
				</div>
			`;
			$("#el-context-view").html(html);                                    // Set context view HTML
		});

		$(document).on("click", ".tab-btn", (e) => {                               // ON TAB CLICK
			let t = $(e.currentTarget).data("tab");                                // Get tab ID
			this.SwitchTab(t);                                                   // Switch tab
		});

		$("#el-btn-search").on("click", () => {                                    // ON FIND CLICK
			this.FindNext();                                                     // Find next match
		});

		$("#el-inp-search").on("keypress", (e) => {                                 // ON SEARCH ENTER
			if (e.which === 13) this.FindNext();                                 // Find next on Enter
		});
	}

	async FetchTable(table, badgeSelector)                                      // LOAD A TABLE IN PARALLEL
	{
		$(badgeSelector).text(`Connecting ${table}...`).removeClass("score-low").addClass("score-med"); // Loading status
		try {
			let res = await fetch(`${URL}/${table}?limit=1`, {                    // HEAD to get count fast
				method: "HEAD",
				headers: { ...HEADERS, "Prefer": "count=exact" }
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);                // Check response status
			let range = res.headers.get("Content-Range");                        // Parse range header
			if (!range) throw new Error("Range missing");                      // Check range
			let total = parseInt(range.split("/")[1]);                           // Parse total count
			let selectCols = table == "mentions" ?                                  // Columns selection
				"mention_id,source,source_year,county,confidence,full_name,first_name,middle_name,last_name,maiden_name,birth_year,death_year,race,gender,occupation,legal_status,is_enslaver,norm_first_name,nysiis_last_name,soundex_last_name,norm_race,norm_occupation,location_id,head,household_id,family_id,narrative,created" :
				"*";
			let limit = 10000;                                                   // Large chunk size
			let cap = total;                                                         // load all mentions
			let offsets = [];                                                    // Offsets array
			for (let i = 0; i < Math.min(total, cap); i += limit) offsets.push(i);   // Fill offsets (capped)

			let fetchChunk = async (offset, attempt = 1) => {                          // FETCH CHUNK WITH RETRY
				try {
					let url = `${URL}/${table}?limit=${limit}&offset=${offset}&select=${selectCols}`; // Construct url
					let r = await fetch(url, { headers: HEADERS });                  // Fetch chunk
					if (!r.ok) throw new Error(`HTTP ${r.status}`);            // Verify response
					return await r.json();                                     // Return data
				} catch (e) {
					if (attempt >= 3) throw e;                                 // Fail if max attempts
					let delay = attempt * 1000;                                  // Dynamic wait delay
					console.warn(`Retry ${attempt} for offset ${offset}`, e);   // Warning log
					await new Promise(res => setTimeout(res, delay));             // Wait for delay
					return fetchChunk(offset, attempt + 1);                       // Try again
				}
			};

			let data = new Array(offsets.length);                                // Array for workers
			let idx = 0;                                                         // Current offset pointer
			let active = 0;                                                      // Active fetches count
			let loadedCount = 0;                                                 // Total loaded counter
			let concurrency = 10;                                                // Concurrency limit (higher = faster)

			await new Promise((resolve, reject) => {                              // CONCURRENT POOL WORKER
				let next = () => {                                                 // RUN WORKER TASK
					if (idx >= offsets.length) {                               // Out of tasks?
						if (active == 0) resolve();                            // Resolve if done
						return;                                                // Exit task
					}
					let curIdx = idx++;                                          // Capture pointer index
					let offset = offsets[curIdx];                                // Get chunk offset
					active++;                                                  // Increment active count
					fetchChunk(offset)
						.then(chunk => {
							active--;                                          // Decrement active count
							data[curIdx] = chunk;                                // Store chunk result
							loadedCount += chunk.length;                         // Update loaded count
							let pct = Math.round((loadedCount / total) * 100);     // Calculate percentage
							$(badgeSelector).text(`Fetching... ${loadedCount}/${total} (${pct}%)`); // Update UI badge text
							next();                                            // Fetch next chunk
						})
						.catch(err => {
							reject(err);                                       // Reject on error
						});
				};
				for (let w = 0; w < Math.min(concurrency, offsets.length); ++w) next(); // Spin up workers
			});

			let flatData = data.flat();                                          // Flatten array results
			if (table == "mentions") {
				this.mentions = flatData;                                        // Store mentions list
				this.mentionsLoaded = true;                                      // Set loaded flag
				this.mentionsLoading = false;                                    // Clear loading flag
			} else {
				this.assertions = flatData;                                      // Store assertions list
				this.assertionsLoaded = true;                                    // Set loaded flag
				this.assertionsLoading = false;                                  // Clear loading flag
			}

			console.log(`Loaded ${flatData.length} rows from ${table}`);       // Log successful load
			let label = table.charAt(0).toUpperCase() + table.slice(1);            // Label casing name
			$(badgeSelector).text(`${label}: ${flatData.length}`).removeClass("score-med").addClass("ready"); // Set ready badge
			this.CheckReady();                                                 // Check if both tables loaded
		} catch (err) {
			$(badgeSelector).text(`Error: ${table}`).removeClass("score-med").addClass("score-low"); // Set error badge
			throw err;                                                         // Rethrow to caller
		}
	}

	CheckReady()                                                               // CHECK IF READY
	{
		if (this.mentionsLoaded) $("#el-btn-run").prop("disabled", false);       // Allow matching if mentions loaded
	}

	async RunMatching()                                                        // RUN MATCHING ENGINE ON MENTIONS
	{
		if (this.mentions.length === 0) return;                                // Quit if no data
		$("#el-btn-run").prop("disabled", true);                                // Disable match btn
		$("#el-progress-container").removeClass("hidden");                     // Show progress
		this.UpdateProgress(5, "Filtering by source...");                       // Step 0 status

		let pool = this.sourceFilter.size === 0 || this.sourceFilter.size === SOURCES.length
			? this.mentions                                                     // Use all if all/none selected
			: this.mentions.filter(m => this.sourceFilter.has(m.source));        // Filter by selected sources
		console.log(`Source filter: ${pool.length} of ${this.mentions.length} mentions`); // Log count

		this.UpdateProgress(10, "Building name frequency map...");              // Step 1 status

		let freqMaps = buildNameFrequencies(pool);                               // Build name frequency map

		this.UpdateProgress(20, "Building context maps...");                    // Step 1.5 status

		let mentionMap = new Map();                                              // Mention ID map
		let householdMap = new Map();                                            // Household ID map
		let familyMap = new Map();                                               // Family ID map
		
		for (let m of this.mentions) {                                           // Loop all mentions (not just pool)
			m._mf1 = (m.norm_first_name || m.first_name || "").toString().trim().toLowerCase(); // Cache normalized first name
			m._ml1 = (m.nysiis_last_name || m.last_name || "").toString().trim().toLowerCase(); // Cache normalized last name
			mentionMap.set(m.mention_id, m);
			if (m.household_id) {
				if (!householdMap.has(m.household_id)) householdMap.set(m.household_id, []);
				householdMap.get(m.household_id).push(m);
			}
			if (m.family_id) {
				if (!familyMap.has(m.family_id)) familyMap.set(m.family_id, []);
				familyMap.get(m.family_id).push(m);
			}
		}

		let assertionMap = new Map();                                            // Assertion subject_id map
		for (let a of this.assertions) {                                         // Loop all assertions
			a._pred = (a.predicate || "").toLowerCase();
			a._objStrNorm = a.object_string ? a.object_string.trim().toLowerCase() : "";
			if (!assertionMap.has(a.subject_id)) assertionMap.set(a.subject_id, []);
			assertionMap.get(a.subject_id).push(a);
		}

		let context = { mentionMap, householdMap, familyMap, assertionMap };     // Context object

		this.UpdateProgress(30, "Generating blocking keys...");                 // Step 2 status

		let engine = new MatchEngine(this.matchOptions);                         // Initialize engine
		let blocks = new Map();                                                  // Blocks map
		let mCount = pool.length;                                                // Pool count
		for (let i = 0; i < mCount; ++i) {                                           // Generate block indices
			let m = pool[i];                                                     // Current mention
			let keys = engine.GetBlockKeys(m);                                   // Get block keys
			for (let k of keys) {                                              // Map keys to mentions
				if (!blocks.has(k)) blocks.set(k, []);
				blocks.get(k).push(m);
			}
			if (i > 0 && i % 5000 === 0) {                                       // Yield occasionally
				let pct = 30 + Math.round((i / mCount) * 20);                    // 30 to 50
				this.UpdateProgress(pct, `Generating blocking keys...`);
				await new Promise(r => setTimeout(r, 0));
			}
		}

		this.UpdateProgress(50, "Generating candidate pairs...");               // Step 3 status

		let pairs = new Map();                                                   // Unique pairs map
		let blockList = Array.from(blocks.values());                             // Blocks values
		let bCount = blockList.length;                                           // Blocks count
		for (let b = 0; b < bCount; ++b) {                                           // Build pair candidates
			let list = blockList[b];                                             // Current block list
			let lSize = list.length;                                             // List size
			if (lSize < 2) continue;                                           // Skip tiny blocks
			for (let i = 0; i < lSize; ++i) {                                        // Compare nested records
				let m1 = list[i];
				for (let j = i + 1; j < lSize; ++j) {
					let m2 = list[j];
					let id1 = m1.mention_id;
					let id2 = m2.mention_id;
					if (id1 === id2) continue;                                 // Skip self-matches
					if (m1.source === m2.source) continue;                     // Skip within-source matches
					let key = id1 < id2 ? `${id1}|${id2}` : `${id2}|${id1}`;     // Unique key representation
					if (pairs.has(key)) continue;                              // Prevent duplicate evaluations

					let set1 = id1 < id2 ? m1 : m2;
					let set2 = id1 < id2 ? m2 : m1;
					pairs.set(key, { m1: set1, m2: set2 });                          // Add candidate pair
				}
			}
			if (b > 0 && b % 1000 === 0) {                                       // Yield occasionally
				let pct = 50 + Math.round((b / bCount) * 20);                    // 50 to 70
				this.UpdateProgress(pct, `Generating candidate pairs...`);
				await new Promise(r => setTimeout(r, 0));
			}
		}

		this.UpdateProgress(70, "Scoring candidate pairs...");                  // Step 4 status

		let candidateList = Array.from(pairs.values());                          // Candidates array
		let cCount = candidateList.length;                                       // Candidates count

		this.tier1 = [];                                                         // Reset Tier 1 matches
		this.tier2 = [];                                                         // Reset Tier 2 matches
		this.tier3 = [];                                                         // Reset Tier 3 matches

		for (let c = 0; c < cCount; ++c) {                                           // Loop candidates
			let pair = candidateList[c];                                         // Current pair
			let res = engine.CalculateScore(pair.m1, pair.m2, freqMaps, context);  // Calculate score
			if (res.score >= 130) {                                              // Tier 1: name + birth year
				this.tier1.push({ m1: pair.m1, m2: pair.m2, score: res.score, details: res.details });
			} else if (res.score >= 80) {                                        // Tier 2: strong name match
				this.tier2.push({ m1: pair.m1, m2: pair.m2, score: res.score, details: res.details });
			} else if (res.score >= 50) {                                        // Tier 3: possible match
				this.tier3.push({ m1: pair.m1, m2: pair.m2, score: res.score, details: res.details });
			}

			if (c > 0 && c % 5000 === 0) {                                       // Yield occasionally
				let pct = 70 + Math.round((c / cCount) * 20);                    // 70 to 90
				this.UpdateProgress(pct, `Scoring candidate pairs...`);
				await new Promise(r => setTimeout(r, 0));
			}
		}

		this.tier1.sort((a, b) => b.score - a.score);                              // Sort Tier 1 descending
		this.tier2.sort((a, b) => b.score - a.score);                              // Sort Tier 2 descending
		this.tier3.sort((a, b) => b.score - a.score);                              // Sort Tier 3 descending

		$("#el-cnt-1").text(this.tier1.length);                                  // Set Tier 1 badge
		$("#el-cnt-2").text(this.tier2.length);                                  // Set Tier 2 badge
		$("#el-cnt-3").text(this.tier3.length);                                  // Set Tier 3 badge

		this.UpdateProgress(90, "Sorting and rendering results...");            // Step 5 status

		$("#el-results-panel").removeClass("hidden");                          // Show results panel
		this.SwitchTab(1);                                                       // Open default Tier 1

		this.UpdateProgress(100, "Done.");                                      // Finish matching
		setTimeout(() => $("#el-progress-container").addClass("hidden"), 1500);   // Hide progress UI
		$("#el-btn-run").prop("disabled", false);                               // Enable run button
	}

	SwitchTab(t)                                                               // SWITCH ACTIVE TIER TAB
	{
		this.currentTab = parseInt(t);                                           // Save selected tab index
		$(".tab-btn").removeClass("active");                                     // Remove active from all tabs
		$(`.tab-btn[data-tab="${t}"]`).addClass("active");                       // Set active on current tab
		this.searchIndex = -1;                                                   // Reset search index
		this.searchTerm = "";                                                    // Reset search term
		$("#el-inp-search").val("");                                             // Clear search input
		this.RenderResults();                                                    // Render results for tab
	}

	async RenderResults()                                                            // RENDER RESULTS LIST
	{
		let $list = $("#el-matches-list");                                       // Target list container
		$list.empty();                                                         // Reset results list

		let results = this.currentTab === 1 ? this.tier1 : (this.currentTab === 2 ? this.tier2 : this.tier3); // Get active data
		let tierLabel = `Tier ${this.currentTab} (${results.length} matches)`;    // Tier label string
		$("#el-tier-label").text(tierLabel);                                     // Update tier label

		if (results.length === 0) {                                            // Check results length
			$list.html("<div style='padding:20px; text-align:center; color:#64748b;'>No matches found.</div>"); // Empty status
			return;
		}

		$("#el-progress-container").removeClass("hidden");                     // Show progress
		this.UpdateProgress(0, "Rendering matches...");                        // Init progress

		let htmlArray = [];                                                      // HTML accumulator array
		let len = results.length;                                                // Render all rows
		for (let i = 0; i < len; ++i) {                                              // Render each item
			let m = results[i];                                                  // Current match record
			let cls = "score-low";                                               // Badge class
			if (m.score >= 130) cls = "ready";                                   // Score high (Tier 1)
			else if (m.score >= 80) cls = "score-med";                           // Score med (Tier 2)

			let tagsHtml = (m.details || "").split(", ").map(d => {                 // Tag items
				let ext = "";                                                    // Tag subclass modifier
				if (d.includes("Mismatch") || d.includes("Gap") || d.includes("Exceeded") || d.match(/-\d+/)) {
					ext = " ev-negative";                                         // Style negative tags red
				}
				return `<span class="ev-tag${ext}">${d}</span>`;               // Return tag element
			}).join("");

			htmlArray.push(`
				<div class="match-item" data-id1="${m.m1.mention_id}" data-id2="${m.m2.mention_id}">
					<div class="match-header">
						<span class="badge ${cls}" style="font-size:1.1em;">${m.score}</span>
						<span style="font-size:0.85rem; color:#64748b;">Source: ${m.m1.source} vs ${m.m2.source}</span>
					</div>
					<div class="match-grid">
						<div class="rec">
							<span class="mention-id-link el-clickable" style="text-decoration:underline;">Mention 1 (${m.m1.mention_id.substring(0, 8)})</span>
							<strong>${m.m1.full_name}</strong>
							<span>Born: ${m.m1.birth_year || "Unknown"} | County: ${m.m1.county || "Unknown"} | ${m.m1.race || "U"}/${m.m1.gender || "U"}</span>
							<span>Occ: ${m.m1.occupation || "Unknown"}</span>
						</div>
						<div class="rec">
							<span class="mention-id-link el-clickable" style="text-decoration:underline;">Mention 2 (${m.m2.mention_id.substring(0, 8)})</span>
							<strong>${m.m2.full_name}</strong>
							<span>Born: ${m.m2.birth_year || "Unknown"} | County: ${m.m2.county || "Unknown"} | ${m.m2.race || "U"}/${m.m2.gender || "U"}</span>
							<span>Occ: ${m.m2.occupation || "Unknown"}</span>
						</div>
					</div>
					<div style="margin-top:10px;">
						${tagsHtml}
					</div>
				</div>
			`);

			if (i > 0 && i % 500 === 0) {
				let pct = Math.round((i / len) * 100);                           // Calc percent
				this.UpdateProgress(pct, `Rendering matches...`);                // Update UI
				$list[0].insertAdjacentHTML('beforeend', htmlArray.join(""));    // PROGRESSIVE RENDER
				htmlArray = [];                                                  // Clear buffer
				await new Promise(r => setTimeout(r, 0));                        // Yield to main thread
			}
		}

		if (htmlArray.length > 0) {
			$list[0].insertAdjacentHTML('beforeend', htmlArray.join(""));      // Render remaining
		}
		
		this.UpdateProgress(100, "Done.");                                     // Final render step
		setTimeout(() => $("#el-progress-container").addClass("hidden"), 1000); // Hide progress
	}

	FindNext()                                                                 // SEARCH TAB RESULTS
	{
		let term = $("#el-inp-search").val().trim().toLowerCase();                 // Get search term
		if (!term) return;                                                       // Quit if empty

		if (term !== this.searchTerm) {                                          // New search term?
			this.searchTerm = term;                                                // Set search term
			this.searchIndex = -1;                                                 // Reset search index
		}

		let data = this.currentTab === 1 ? this.tier1 : (this.currentTab === 2 ? this.tier2 : this.tier3); // Get active data
		if (data.length === 0) return;                                           // Quit if empty

		let found = false;                                                         // Found match tracker
		let start = this.searchIndex + 1;                                            // Set starting position

		if (start >= data.length) {                                              // Past last item?
			if (confirm("End of list reached. Continue from top?")) {            // Confirm top loop
				start = 0;                                                         // Loop to top
			} else {
				return;                                                          // Cancel search
			}
		}

		for (let i = start; i < data.length; ++i) {                                    // Loop through data
			let item = data[i];                                                    // Current match item
			let content = JSON.stringify(item).toLowerCase();                      // Stringify object details
			if (content.includes(term)) {                                        // Match term?
				this.searchIndex = i;                                              // Update index
				let $el = $("#el-matches-list .match-item").eq(i);                 // Get DOM item
				this.ScrollToMatch($el);                                         // Scroll item to view
				found = true;                                                      // Mark as found
				break;                                                           // Stop loop
			}
		}

		if (!found) {                                                            // Not found?
			if (start > 0) {                                                     // Started past top?
				if (confirm("Reached end. Continue from top?")) {                // Confirm top loop
					this.searchIndex = -1;                                         // Reset search index
					this.FindNext();                                             // Retry search
				}
			} else {
				alert("No matches found.");                                      // Alert failure
			}
		}
	}

	ScrollToMatch($el)                                                         // SCROLL MATCH TO VIEW
	{
		$("#el-matches-list .match-item").removeClass("search-highlight");        // Reset other Highlights
		$el.addClass("search-highlight");                                        // Highlight current match
		$el[0].scrollIntoView({ behavior: "smooth", block: "center" });          // Scroll element to center
	}

	UpdateProgress(pct, text)                                                   // UPDATE PROGRESS STATUS
	{
		$("#el-progress-bar-fill").css("width", `${pct}%`);                      // Set progress width
		$("#el-progress-text").text(`${text} (${pct}%)`);                       // Set status text
	}
}

// Global App Pointer
var app = null;                                                                  // Global pointer instance

$(document).ready(() => {                                                        // DOCUMENT READY
	app = new App();                                                             // Init new instance
	
	// Automatically load mentions and assertions
	$("#el-st-mentions").click();
	$("#el-st-assertions").click();
});
