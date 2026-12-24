// Keeps rendered text from contacting other sites by itself. An image in Markdown loads as soon as
// it is on the page, and its address alone can tell that site who is reading, or carry text out of
// a document. Links stay: they do nothing until someone clicks them.

/** Attributes that load something without a click. */
const LOADS = ['src', 'srcset', 'poster', 'background', 'data', 'lowsrc', 'dynsrc'];
/** Already in the page: nothing is requested. */
const local = (url: string) => /^\s*(data|blob):/i.test(url) || /^\s*#/.test(url) || !url.trim();
/** CSS that can load a file; a backslash can spell any of these another way. */
const cssLoads = (css: string) => /url|image|@import|src|\\/i.test(css);

/** Things to fill in or press. In someone else's text they could pass for part of this site. */
const CONTROLS = 'button, textarea, select, datalist, input';
/** Classes the renderer itself uses. Any other could borrow this site's own look or position. */
const OWN_CLASS = /^(hljs[\w-]*|\w+_+|md-code(-bar)?|md-copy|btn|ghost|compact)$/;

/**
 * Takes out what could pass for part of this site: forms and their fields (what is typed there
 * would go to another site), and styles for the whole page. The words inside stay. With `strict`,
 * for text from a model, inline styles, ids and foreign classes go too, so nothing can cover the page.
 */
function dropControls(root: HTMLElement, strict: boolean) {
  for (const el of root.querySelectorAll('style')) el.remove();
  for (const el of root.querySelectorAll('form, dialog')) el.replaceWith(...el.childNodes);
  for (const el of root.querySelectorAll(CONTROLS)) {
    if (strict && el.matches('.md-code > .md-code-bar > button.md-copy[type="button"]')) continue;
    if (el.matches('input[type="checkbox"]')) { el.setAttribute('disabled', ''); continue; } // a task list
    el.remove();
  }
  if (!strict) return;
  for (const el of root.querySelectorAll('[style], [id], [name], [class]')) {
    for (const a of ['style', 'id', 'name']) el.removeAttribute(a);
    const own = [...el.classList].filter((c) => OWN_CLASS.test(c));
    if (own.length) el.setAttribute('class', own.join(' ')); else el.removeAttribute('class');
  }
}

/**
 * Sanitized `html` without anything that would load from an address, except addresses in `allowed`.
 * A blocked image becomes a link to it. `blocked` lists what was taken out.
 */
export function blockRemote(html: string, allowed: ReadonlySet<string> = new Set(), strict = false): { html: string; blocked: string[] } {
  // A document from DOMParser is inert: nothing in it loads or runs.
  const doc = new DOMParser().parseFromString(html, 'text/html');
  dropControls(doc.body, strict);
  const blocked = new Set<string>();
  const stop = (what: string) => { if (allowed.has(what)) return false; blocked.add(what); return true; };
  for (const el of doc.body.querySelectorAll('*')) {
    const tag = el.localName.toLowerCase();
    if (el.hasAttribute('style') && cssLoads(el.getAttribute('style')!) && stop(el.getAttribute('style')!)) el.removeAttribute('style');
    let image = '';
    for (const a of [...el.attributes]) {
      const name = a.name.toLowerCase();
      // In SVG, href loads the file, and so can url() in fill, filter, mask and others.
      const svg = el.namespaceURI === 'http://www.w3.org/2000/svg' && tag !== 'a';
      const loads = LOADS.includes(name) || (svg && (name === 'href' || name === 'xlink:href'))
        ? !local(a.value) : svg && name !== 'style' && /url\s*\(\s*['"]?\s*[^#'"\s]|\\/i.test(a.value);
      if (!loads || !stop(a.value)) continue;
      el.removeAttribute(a.name);
      if (tag === 'img' && name === 'src') image = a.value;
    }
    if (image) {
      // A link in a link isn't possible, so an image that is one leaves only its text.
      const link = el.closest('a') ? doc.createElement('span') : Object.assign(doc.createElement('a'), { href: image, target: '_blank', rel: 'noopener noreferrer' });
      link.textContent = el.getAttribute('alt')?.trim() || image;
      el.replaceWith(link);
    }
  }
  return { html: doc.body.innerHTML, blocked: [...blocked] };
}
