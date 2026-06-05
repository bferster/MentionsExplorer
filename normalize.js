// MentionsExplorer Normalization Module

// --- NYSIIS Algorithm ---
export function nysiis(name) {
    if (!name) return "";
    let s = name.toUpperCase().replace(/[^A-Z]/g, "");
    if (!s) return "";

    if (s.startsWith("MAC")) s = "MC" + s.substring(3);
    else if (s.startsWith("KN")) s = "N" + s.substring(2);
    else if (s.startsWith("SCH")) s = "S" + s.substring(3);

    if (s.endsWith("EE") || s.endsWith("IE")) s = s.substring(0, s.length - 2) + "Y";
    else if (s.match(/(DT|RT|RD|NT|ND)$/)) s = s.substring(0, s.length - 2) + "D";

    if (s.endsWith("S") || s.endsWith("A")) s = s.substring(0, s.length - 1);

    let result = s[0];
    for (let i = 1; i < s.length; i++) {
        let ch = s[i];
        let next = i + 1 < s.length ? s[i + 1] : "";
        let prev = s[i - 1];

        if (ch === 'A' || ch === 'E' || ch === 'I' || ch === 'O' || ch === 'U') ch = 'A';
        else if (ch === 'Q') ch = 'G';
        else if (ch === 'Z') ch = 'S';
        else if (ch === 'M') ch = 'N';
        else if (ch === 'P' && next === 'H') { ch = 'F'; i++; }
        else if (ch === 'K') ch = 'C';
        else if (ch === 'H' && (!isVowel(prev) || !isVowel(next))) continue;
        else if (ch === 'W' && isVowel(prev)) continue;

        if (ch !== result[result.length - 1]) result += ch;
    }
    return result;
}

function isVowel(c) {
    return c === 'A' || c === 'E' || c === 'I' || c === 'O' || c === 'U';
}

// --- Soundex Algorithm ---
export function getSoundex(string) {
    if (!string) return "";
    const s = string.toUpperCase().replace(/[^A-Z]/g, "");
    if (s.length === 0) return "";
    const codes = {
        B: "1", F: "1", P: "1", V: "1",
        C: "2", G: "2", J: "2", K: "2", Q: "2", S: "2", X: "2", Z: "2",
        D: "3", T: "3",
        L: "4",
        M: "5", N: "5",
        R: "6"
    };

    let result = s[0];
    let prevCode = codes[s[0]] || "";
    for (let i = 1; i < s.length && result.length < 4; i++) {
        const ch = s[i];
        const code = codes[ch];
        if (code) {
            if (code !== prevCode) result += code;
            prevCode = code;
        } 
        else if (ch === "H" || ch === "W") {
            // transparent
        } else {
            prevCode = ""; 
        }
    }
    return (result + "000").slice(0, 4);
}

// --- Jaro-Winkler Algorithm ---
export function jaroWinkler(s1, s2) {
    if (!s1 || !s2) return 0.0;
    if (s1 === s2) return 1.0;

    s1 = s1.toLowerCase();
    s2 = s2.toLowerCase();

    const matchDistance = Math.floor(Math.max(s1.length, s2.length) / 2) - 1;
    let s1Matches = new Array(s1.length).fill(false);
    let s2Matches = new Array(s2.length).fill(false);
    let matches = 0;

    for (let i = 0; i < s1.length; i++) {
        const start = Math.max(0, i - matchDistance);
        const end = Math.min(i + matchDistance + 1, s2.length);
        for (let j = start; j < end; j++) {
            if (s2Matches[j]) continue;
            if (s1[i] !== s2[j]) continue;
            s1Matches[i] = true;
            s2Matches[j] = true;
            matches++;
            break;
        }
    }

    if (matches === 0) return 0.0;

    let t = 0;
    let point = 0;
    for (let i = 0; i < s1.length; i++) {
        if (!s1Matches[i]) continue;
        while (!s2Matches[point]) point++;
        if (s1[i] !== s2[point]) t++;
        point++;
    }
    t = t / 2;

    const jaro = ((matches / s1.length) + (matches / s2.length) + ((matches - t) / matches)) / 3.0;

    let prefix = 0;
    for (let i = 0; i < Math.min(4, Math.min(s1.length, s2.length)); i++) {
        if (s1[i] === s2[i]) prefix++;
        else break;
    }

    return jaro + prefix * 0.1 * (1.0 - jaro);
}

// --- Fellegi-Sunter ---
export function buildNameFrequencies(dataset) {
    const firstFreq = new Map();
    const lastFreq = new Map();

    for (let row of dataset) {
        if (row.first_name) {
            let f = row.first_name.trim().toLowerCase();
            firstFreq.set(f, (firstFreq.get(f) || 0) + 1);
        }
        if (row.last_name) {
            let l = row.last_name.trim().toLowerCase();
            lastFreq.set(l, (lastFreq.get(l) || 0) + 1);
        }
    }
    return { firstFreq, lastFreq };
}

export function getNameWeightModifier(name, freqMap) {
    if (!name) return 0;
    const count = freqMap.get(name.trim().toLowerCase()) || 0;
    if (count === 0) return 0;
    if (count <= 5) return 15;
    if (count <= 20) return 5;
    if (count <= 100) return 0;
    if (count <= 500) return -5;
    return -15;
}
