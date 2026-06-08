// MentionsExplorer Match Engine
import { jaroWinkler, getNameWeightModifier } from './normalize.js';

export class MatchEngine
{
	constructor(options)
	{
		this.options=options || {};                                            // Set options
	}

	GetBlockKeys(m)                                                            // GET BLOCKING KEYS FOR MENTION
	{
		const keys=[];                                                         // Keys list
		const clean=(val)=>(val || "").toString().trim().toUpperCase();        // Clean string helper
		let first=clean(m.norm_first_name || m.first_name);                    // First name
		let nysiisLast=clean(m.nysiis_last_name);                              // Phonetic last
		let last=clean(m.last_name);                                           // Last name
		let gender=clean(m.gender || "U");                                     // Gender
		let by=m.birth_year;                                                   // Birth year

		if (nysiisLast && first) keys.push(`B1:${nysiisLast}|${first}|${gender}`); // Block 1
		if (first && by) keys.push(`B2:${first}|${by}|${gender}`);             // Block 2
		if (last && by) keys.push(`B3:${last}|${by}|${gender}`);               // Block 3
		return keys;
	}

	CalculateScore(m1,m2,freqMaps,context)                                             // CALCULATE SIMILARITY SCORE
	{
		let opt=this.options;                                                  // Options shortcut
		let score=0;                                                           // Score accumulator
		const details=[];                                                      // Reasons array
		const clean=(val)=>(val || "").toString().trim().toUpperCase();        // Clean helper
		const norm=(val)=>(val || "").toString().trim().toLowerCase();          // Lowercase helper

		let f1=norm(m1.first_name); let f2=norm(m2.first_name);                // First names
		let mf1 = m1._mf1 || (m1.norm_first_name || m1.first_name || "").toString().trim().toLowerCase();
		let mf2 = m2._mf1 || (m2.norm_first_name || m2.first_name || "").toString().trim().toLowerCase();
		let ml1 = m1._ml1 || (m1.nysiis_last_name || m1.last_name || "").toString().trim().toLowerCase();
		let ml2 = m2._ml1 || (m2.nysiis_last_name || m2.last_name || "").toString().trim().toLowerCase();
		let l1=norm(m1.last_name); let l2=norm(m2.last_name);                  // Last names
		let n1=norm(m1.norm_first_name); let n2=norm(m2.norm_first_name);      // Normalized first
		let full1=norm(m1.full_name); let full2=norm(m2.full_name);            // Full names
		let gen1=clean(m1.gender); let gen2=clean(m2.gender);                  // Genders
		let race1=clean(m1.race); let race2=clean(m2.race);                    // Races
		let by1=m1.birth_year; let by2=m2.birth_year;                          // Birth years
		let occ1=norm(m1.norm_occupation); let occ2=norm(m2.norm_occupation);  // Occupations
		let nysiis1=clean(m1.nysiis_last_name); let nysiis2=clean(m2.nysiis_last_name); // NYSIIS last

		// --- BIRTH YEAR CONSTRAINT ---
		if (by1 && by2) {
			let diff=Math.abs(by1 - by2);                                      // Calculate diff
			let allowed=true;                                                  // Constraint flag
			if (opt.birthYearLimit === "exact" && diff !== 0) allowed=false;
			else if (opt.birthYearLimit === "1" && diff > 1) allowed=false;
			else if (opt.birthYearLimit === "2" && diff > 2) allowed=false;
			else if (opt.birthYearLimit === "3" && diff > 3) allowed=false;
			else if (opt.birthYearLimit === "5" && diff > 5) allowed=false;
			else if (opt.birthYearLimit === "10" && diff > 10) allowed=false;

			if (!allowed) return { score: 0, details: "Birth Year Limit Exceeded" }; // Exit if out of range
		}

		// --- NAME MATCH ---
		let nameMatched=false;                                                 // Name match flag
		if (opt.exactName && full1 === full2 && full1) {
			score+=100; details.push("Exact Full Name");                        // Exact full name
			nameMatched=true;
		} else if (opt.exactName && l1 === l2 && f1 === f2 && l1) {
			score+=80; details.push("Exact First/Last Name");                  // Exact first/last
			nameMatched=true;
		} else if (opt.nickname && l1 === l2 && n1 === n2 && l1) {
			score+=70; details.push("Exact Last + Nickname First");            // Nickname first
			nameMatched=true;
		} else if (l1 === l2 && l1) {
			let jw=jaroWinkler(f1, f2);                                        // JW similarity
			if (jw > 0.8) {
				score+=60; details.push(`Exact Last + Fuzzy First (${jw.toFixed(2)})`); // Fuzzy first
				nameMatched=true;
			} else if (f1.length === 1 || f2.length === 1) {
				if (f1[0] === f2[0]) { score+=40; details.push("Exact Last + Init First"); } // Init match
			}
		} else {
			let jw=jaroWinkler(f1, f2);                                        // JW first name only
			if (jw >= 0.85) { score+=20; details.push(`Fuzzy First Name Only (${jw.toFixed(2)})`); }
		}

		// --- SOUNDEX ---
		if (opt.soundex && m1.soundex_last_name && m2.soundex_last_name) {
			if (clean(m1.soundex_last_name) === clean(m2.soundex_last_name)) {
				score+=15; details.push("Soundex Last Match");                 // Soundex last match
			}
		}

		// --- FELLEGI-SUNTER FREQUENCY ---
		if (opt.felengi && freqMaps && score > 0) {
			let modF=getNameWeightModifier(f1, freqMaps.firstFreq);            // First name weight
			if (modF !== 0) { score+=modF; details.push(`Freq First: ${modF}`); } // Add modifier
			let modL=getNameWeightModifier(l1, freqMaps.lastFreq);             // Last name weight
			if (modL !== 0) { score+=modL; details.push(`Freq Last: ${modL}`); } // Add modifier
		}

		// --- BIRTH YEAR SCORE ---
		if (by1 && by2) {
			let diff=Math.abs(by1 - by2);                                      // Calculate diff
			if (diff === 0) { score+=50; details.push("Exact Birth Year"); }
			else if (diff <= 2) { score+=30; details.push("Birth Year +/- 2"); }
			else if (diff <= 5) { score+=5; details.push("Birth Year +/- 5"); }
			if (diff > 15) { score-=50; details.push("Birth Year Gap > 15"); }  // Gap penalty
		}

		// --- OCCUPATION ---
		if (opt.occupation && occ1 === occ2 && occ1) {
			score+=10; details.push("Occupation Match");                       // Occupation match
		}

		// --- GENDER MISMATCH ---
		if (opt.gender && gen1 && gen2 && gen1 !== gen2) {
			score-=200; details.push("Gender Mismatch");                       // Gender penalty
		}

		// --- NYSIIS MISMATCH ---
		if (opt.nysiis && nysiis1 && nysiis2 && nysiis1 !== nysiis2) {
			score-=100; details.push("NYSIIS Last Mismatch");                  // NYSIIS penalty
		}

		// --- RACE MISMATCH ---
		if (opt.race && race1 && race2 && race1 !== race2) {
			if ((race1 === "W" && (race2 === "B" || race2 === "M")) || (race2 === "W" && (race1 === "B" || race1 === "M"))) {
				score-=50; details.push("Race Mismatch (B/M vs W)");           // Race penalty
			}
		}

		// --- HOUSEHOLD / FAMILY BOOSTING ---
		if (context) {
			// HEAD MATCH
			if (opt.head && m1.head && m2.head) {
				score+=20; details.push("Both Head of Household");
			}

			// HOUSEHOLD MEMBER CROSS-MATCH
			if (opt.household && m1.household_id && m2.household_id) {
				let hh1 = context.householdMap.get(m1.household_id) || [];
				let hh2 = context.householdMap.get(m2.household_id) || [];
				// Filter out self
				let h1 = hh1.filter(m => m.mention_id !== m1.mention_id).slice(0, 30);
				let h2 = hh2.filter(m => m.mention_id !== m2.mention_id).slice(0, 30);

				let matchCount = 0;
				for (let mem1 of h1) {
					for (let mem2 of h2) {
						let mf1 = mem1._mf1;
						let mf2 = mem2._mf1;
						if (mf1 && mf2 && (mf1 === mf2 || jaroWinkler(mf1, mf2) > 0.85)) {
							matchCount++;
							break; // Count once per mem1
						}
					}
				}
				if (matchCount > 0) {
					score += 20 * matchCount;
					details.push(`${matchCount} Household Member Match${matchCount>1?'es':''}`);
				}
			}

			// FAMILY MEMBER CROSS-MATCH
			if (opt.household && m1.family_id && m2.family_id) {
				let hh1 = context.familyMap.get(m1.family_id) || [];
				let hh2 = context.familyMap.get(m2.family_id) || [];
				// Filter out self AND filter out household members to avoid double counting
				let h1 = hh1.filter(m => m.mention_id !== m1.mention_id && (!m.household_id || m.household_id !== m1.household_id)).slice(0, 30);
				let h2 = hh2.filter(m => m.mention_id !== m2.mention_id && (!m.household_id || m.household_id !== m2.household_id)).slice(0, 30);

				let matchCount = 0;
				for (let mem1 of h1) {
					for (let mem2 of h2) {
						let mf1 = mem1._mf1;
						let mf2 = mem2._mf1;
						if (mf1 && mf2 && (mf1 === mf2 || jaroWinkler(mf1, mf2) > 0.85)) {
							matchCount++;
							break; // Count once per mem1
						}
					}
				}
				if (matchCount > 0) {
					score += 20 * matchCount;
					details.push(`${matchCount} Family Member Match${matchCount>1?'es':''}`);
				}
			}

			// ASSERTION RELATIONSHIPS (Spouse, Child, Parent)
			let a1 = context.assertionMap.get(m1.mention_id);
			let a2 = context.assertionMap.get(m2.mention_id);

			if (a1 && a2 && a1.length > 0 && a2.length > 0) {
				let evaluateRelationship = (predicates, weight, label) => {
					let matchCount = 0;
					for (let i = 0; i < a1.length; ++i) {
						let r1 = a1[i];
						if (!predicates.includes(r1._pred)) continue;

						for (let j = 0; j < a2.length; ++j) {
							let r2 = a2[j];
							if (!predicates.includes(r2._pred)) continue;

							let name1 = r1._objStrNorm;
							let name2 = r2._objStrNorm;

							if (!name1 && r1.object_id) {
								let mObj = context.mentionMap.get(r1.object_id);
								if (mObj) name1 = mObj._mf1;
							}
							if (!name2 && r2.object_id) {
								let mObj = context.mentionMap.get(r2.object_id);
								if (mObj) name2 = mObj._mf1;
							}

							if (name1 && name2 && (name1 === name2 || jaroWinkler(name1, name2) > 0.85)) {
								score+=weight;
								details.push(`${label} Match`);
								matchCount++;
								break;
							}
						}
					}
				};

				if (opt.spouse) evaluateRelationship(["spouse", "wife", "husband"], 30, "Spouse");
				if (opt.child) evaluateRelationship(["child", "son", "daughter"], 20, "Child");
				if (opt.parent) evaluateRelationship(["parent", "father", "mother"], 20, "Parent");
			}
		}

		return { score, details: details.join(", ") };
	}
}
