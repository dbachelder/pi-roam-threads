// The emoji (or lone symbol) a machine's or a project's name starts with, which a row shows in place of its icon or letters.

const EMOJI = /^\p{RGI_Emoji}$/v;
/**
 * Asks for a character's colour picture. The pattern wants it only after one that is text by default (🖥, ❤); a name may
 * leave it out there, or have it after one that needs none (⚡), as some emoji pickers write it.
 */
const AS_EMOJI = "\u{FE0F}";
/** A symbol (★) or Chinese character (木, or its radical ⽊) that is no emoji; it counts only with a space after it. */
const SYMBOL = /^(?!\p{ASCII})[\p{S}\p{Script=Han}]\p{M}*$/u;

/** The emoji `name` starts with, whole (a flag, a skin tone, a joined one), or the symbol set apart from it, and the name after it; else none. */
export function leadingEmoji(name: string): { readonly emoji: string; readonly rest: string } | undefined {
	const [first] = new Intl.Segmenter().segment(name);
	if (first === undefined) return undefined;
	const { segment } = first;
	const bare = segment.endsWith(AS_EMOJI) ? segment.slice(0, -AS_EMOJI.length) : segment;
	const emoji = [segment, bare, bare + AS_EMOJI].find((each) => EMOJI.test(each));
	const after = name.slice(segment.length);
	const icon = emoji ?? (SYMBOL.test(segment) && /^\s+\S/.test(after) ? segment : undefined);
	return icon === undefined ? undefined : { emoji: icon, rest: after.trim() };
}
