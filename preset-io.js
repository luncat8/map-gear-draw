// owns: compact JS object-literal formatting and safe eval-free parsing for presets
// edit for: .js preset file syntax, clipboard JS literal serialization and parser safety
const presetInlineKeys = new Set([
	'gears', 'particles', 'ink', 'render', 'sound', 'sim', 'palette', 'camera',
	'actual', 'drivers', 'cycles', 'timeline', 'segments'
]);

function presetFormatKey(key) {
	return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : presetFormatString(key);
}

function presetFormatString(value) {
	return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}'`;
}

function presetFormatValue(value, depth, inline) {
	if (value === null) return 'null';
	if (typeof value === 'boolean') return String(value);
	if (typeof value === 'number') return String(Object.is(value, -0) ? 0 : value);
	if (typeof value === 'string') return presetFormatString(value);
	if (Array.isArray(value)) {
		if (!value.length) return '[]';
		const flat = inline || value.every(entry => entry === null || typeof entry !== 'object');
		if (flat) return `[${value.map(entry => presetFormatValue(entry, depth + 1, true)).join(', ')}]`;
		const pad = '\t'.repeat(depth + 1);
		const lines = value.map(entry => `${pad}${presetFormatValue(entry, depth + 1, true)}`);
		return `[\n${lines.join(',\n')}\n${'\t'.repeat(depth)}]`;
	}
	const entries = Object.entries(value).filter(([, entry]) => entry !== undefined);
	if (!entries.length) return '{}';
	if (inline) return `{${entries.map(([k, v]) => `${presetFormatKey(k)}: ${presetFormatValue(v, depth + 1, true)}`).join(', ')}}`;
	const pad = '\t'.repeat(depth + 1);
	const lines = entries.map(([k, v]) => `${pad}${presetFormatKey(k)}: ${presetFormatValue(v, depth + 1, presetInlineKeys.has(k) && k !== 'gears' || k === 'gears' && depth >= 2)}`);
	return `{\n${lines.join(',\n')}\n${'\t'.repeat(depth)}}`;
}

function presetExportObject(preset) {
	const out = {name: preset.name};
	if (preset.description) out.description = preset.description;
	if (preset.id && preset.id !== 'custom') out.id = preset.id;
	if (preset.hasComposition !== false) out.composition = preset.composition;
	if (preset.hasSettings !== false) out.settings = preset.settings;
	return out;
}

function presetFormat(preset) {
	return presetFormatValue(presetExportObject(preset), 0, false);
}

function presetFormatFile(preset) {
	return `const preset = ${presetFormat(preset)};\n`;
}

// safe recursive-descent parser for JS object/array data literals (no eval/Function execution)
function presetParseJs(source) {
	if (typeof source !== 'string' || source.length > 1000000) return null;
	let pos = 0;
	const len = source.length;
	function skip() {
		while (pos < len) {
			const ch = source[pos];
			if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') { pos++; continue; }
			if (ch === '/' && source[pos + 1] === '/') {
				pos += 2;
				while (pos < len && source[pos] !== '\n') pos++;
				continue;
			}
			if (ch === '/' && source[pos + 1] === '*') {
				const end = source.indexOf('*/', pos + 2);
				if (end < 0) throw new Error('Unclosed comment');
				pos = end + 2;
				continue;
			}
			break;
		}
	}
	function readIdent() {
		const start = pos;
		if (pos >= len || !/[A-Za-z_$]/.test(source[pos])) return '';
		pos++;
		while (pos < len && /[A-Za-z0-9_$]/.test(source[pos])) pos++;
		return source.slice(start, pos);
	}
	function readString(quote) {
		pos++;
		let out = '';
		while (pos < len) {
			const ch = source[pos++];
			if (ch === quote) return out;
			if (ch === '\n' || ch === '\r') throw new Error('Unterminated string');
			if (ch !== '\\') { out += ch; continue; }
			const esc = source[pos++];
			if (esc === 'n') out += '\n';
			else if (esc === 'r') out += '\r';
			else if (esc === 't') out += '\t';
			else if (esc === 'b') out += '\b';
			else if (esc === 'f') out += '\f';
			else if (esc === 'x') {
				const hex = source.slice(pos, pos + 2);
				if (!/^[0-9a-fA-F]{2}$/.test(hex)) throw new Error('Bad hex escape');
				pos += 2;
				out += String.fromCharCode(parseInt(hex, 16));
			} else if (esc === 'u') {
				const hex = source.slice(pos, pos + 4);
				if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Error('Bad unicode escape');
				pos += 4;
				out += String.fromCharCode(parseInt(hex, 16));
			} else out += esc;
		}
		throw new Error('Unterminated string');
	}
	function readValue(depth) {
		if (depth > 16) throw new Error('Too deep');
		skip();
		const ch = source[pos];
		if (ch === '{') {
			pos++;
			const obj = {};
			while (true) {
				skip();
				if (source[pos] === '}') { pos++; return obj; }
				const quote = source[pos];
				const key = quote === '\'' || quote === '"' ? readString(quote) : readIdent();
				if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') throw new Error('Bad key');
				skip();
				if (source[pos++] !== ':') throw new Error('Expected colon');
				obj[key] = readValue(depth + 1);
				skip();
				if (source[pos] === ',') { pos++; continue; }
				if (source[pos] === '}') { pos++; return obj; }
				throw new Error('Expected comma or brace');
			}
		}
		if (ch === '[') {
			pos++;
			const arr = [];
			while (true) {
				skip();
				if (source[pos] === ']') { pos++; return arr; }
				arr.push(readValue(depth + 1));
				skip();
				if (source[pos] === ',') { pos++; continue; }
				if (source[pos] === ']') { pos++; return arr; }
				throw new Error('Expected comma or bracket');
			}
		}
		if (ch === '\'' || ch === '"') return readString(ch);
		const numMatch = source.slice(pos).match(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
		if (numMatch && !/[A-Za-z_$]/.test(source[pos + numMatch[0].length] || '')) {
			pos += numMatch[0].length;
			const num = Number(numMatch[0]);
			if (!Number.isFinite(num)) throw new Error('Nonfinite');
			return num;
		}
		const word = readIdent();
		if (word === 'true') return true;
		if (word === 'false') return false;
		if (word === 'null') return null;
		throw new Error('Unexpected token');
	}
	try {
		skip();
		const save = pos;
		const first = readIdent();
		if (first === 'const' || first === 'let' || first === 'var') {
			skip();
			if (!readIdent()) return null;
			skip();
			if (source[pos++] !== '=') return null;
		} else if (first === 'export') {
			skip();
			if (readIdent() !== 'default') return null;
		} else if (first === 'module') {
			skip();
			if (source[pos++] !== '.' || readIdent() !== 'exports') return null;
			skip();
			if (source[pos++] !== '=') return null;
		} else pos = save;
		const result = readValue(0);
		skip();
		if (source[pos] === ';') { pos++; skip(); }
		return pos === len ? result : null;
	} catch {
		return null;
	}
}

const presetIo = {format: presetFormat, formatFile: presetFormatFile, parseJs: presetParseJs};

if (typeof module !== 'undefined') module.exports = {presetIo};
