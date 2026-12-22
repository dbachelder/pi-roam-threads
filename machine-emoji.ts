// The emoji a machine's name starts with, which its row shows in place of the machine's icon.

const EMOJI = /^\p{RGI_Emoji}$/v;
/**
 * Asks for a character's colour picture. The pattern wants it only after one that is text by default (🖥, ❤); a name may
 * leave it out there, or have it after one that needs none (⚡), as some emoji pickers write it.
 */
const AS_EMOJI = "\u{FE0F}";

/** The emoji `name` starts with, whole (a flag, a skin tone, a joined one); none for any other start. */
export function leadingEmoji(name: string): string | undefined {
	const [first] = new Intl.Segmenter().segment(name);
	if (first === undefined) return undefined;
	const { segment } = first;
	const bare = segment.endsWith(AS_EMOJI) ? segment.slice(0, -AS_EMOJI.length) : segment;
	return [segment, bare, bare + AS_EMOJI].find((each) => EMOJI.test(each));
}
