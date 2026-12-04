// The one navigation link that extension pages may carry to a remote address: Privacy & Terms.
// An <a href> is not a resource load, so the "no remote resource" checks strip exactly this anchor before they scan a page.
// Any other remote reference still fails them.

export const POLICY_URL = "https://github.com/AmritSDutta/ai-neev-kit/blob/main/PRIVACY_AND_TERMS.md";
export const POLICY_LINK = `<a href="${POLICY_URL}" target="_blank" rel="noopener noreferrer">Privacy &amp; Terms</a>`;
export const POLICY_FOOTER = `<footer class="legal-line muted">${POLICY_LINK}</footer>`;

export const stripPolicyLink = (html) => String(html).split(POLICY_LINK).join("");
