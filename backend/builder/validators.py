"""Server-side schema validation and sanitization.

This is the authoritative XSS defense: the saved JSON schema is rendered onto a
public page, so the backend only ever stores whitelisted component types, style
keys and safe URLs. Anything unexpected is dropped (styles/props) or rejected
(structure / unknown component types).
"""
import re

from rest_framework import serializers

ALLOWED_COMPONENT_TYPES = {
    'navbar', 'text', 'heading', 'button', 'linkbutton', 'image',
    'section', 'region', 'card', 'divider', 'spacer',
    'list', 'quote', 'badge', 'icon', 'input',
    'container', 'tabs', 'select', 'alert', 'accordion',
    'html', 'themeToggle',
}

# Custom HTML embed cap. The embed renders inside its own sandboxed iframe so
# the runtime threat is contained; we just bound the saved size.
MAX_HTML_EMBED = 50 * 1024
# The most one file may hold: an image, an HTML page, a published page, the
# fonts a site carries. Mirrors MAX_FILE_BYTES in frontend/src/utils/sanitize.js.
MAX_FILE_BYTES = 100 * 1024 * 1024


def text_bytes(value):
    """How many bytes a text takes as UTF-8, the size the limits speak of."""
    return len(value) if value.isascii() else len(value.encode('utf-8'))

# Component types that hold a nested child list (recursively sanitized).
PARENT_TYPES = {'container', 'tabs', 'region'}
MAX_TABS = 12
TAB_ID_RE = re.compile(r'^[A-Za-z0-9_-]{1,40}$')
PALETTE_SLUG_RE = re.compile(r'^[A-Za-z0-9_-]{1,40}$')
# A block's readable in-page anchor. It becomes the element's id on the
# published page, so `#about` links land on it: lowercase slug, starts and ends
# with a letter or digit, and never the reserved `top`.
ANCHOR_RE = re.compile(r'^[a-z0-9](?:[a-z0-9_-]{0,58}[a-z0-9])?$')

MAX_NESTING_DEPTH = 4
MAX_CHILDREN = 60

# The largest box a block can be saved with. The editor holds a box to the same
# numbers (LAYOUT_LIMITS in frontend/src/store/editorStore.js): a box this gate
# changed would move a block the editor still shows where it was put. They are
# a guard against junk, set far past a real design: a page can be 4000 wide
# and grows as long as its content, and a block is as tall as what is in it.
MAX_LAYOUT_X = 5000
MAX_LAYOUT_Y = 200000
MAX_LAYOUT_W = 4000
MAX_LAYOUT_H = 100000

ALLOWED_STYLE_KEYS = {
    'backgroundColor', 'backgroundImage', 'color', 'fontSize', 'fontWeight',
    'fontFamily', 'fontStyle', 'textAlign', 'textDecoration', 'textTransform',
    'lineHeight', 'letterSpacing', 'padding', 'margin', 'borderRadius', 'border',
    'borderColor', 'borderWidth', 'borderStyle', 'width', 'maxWidth',
    'minHeight', 'height', 'boxShadow', 'display', 'gap', 'objectFit', 'opacity',
    'transform', 'filter', 'backdropFilter', 'textShadow', 'aspectRatio',
    'objectPosition', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat',
    'cursor', 'overflow',
    # Digits of equal width (tabular-nums): they decide where a line of
    # figures breaks.
    'fontVariantNumeric',
    'textWrap',
}

ALLOWED_URL_SCHEMES = ('http://', 'https://', 'mailto:', 'tel:')
BLOCKED_URL_SCHEMES = ('javascript:', 'vbscript:', 'data:', 'file:')
# Browsers silently strip C0 controls before interpreting a scheme, so
# java\nscript: becomes javascript: after this check. Reject early.
_URL_CONTROL_CHARS = re.compile(r'[\x00-\x1f\x7f]')
# Detects any scheme at all: a letter followed by letters/digits/+/./- then :.
_HAS_SCHEME = re.compile(r'^[a-zA-Z][a-zA-Z0-9+.\-]*:')


DEFAULT_THEME = {
    'primaryColor': '#0071e3',
    'buttonTextColor': '#ffffff',
    'textColor': '#1d1d1f',
    'mutedColor': '#6e6e73',
    'borderColor': '#d2d2d7',
    'backgroundColor': '#ffffff',
    'surfaceColor': '#ffffff',
    'softColor': '#f5f5f7',
    'headerColor': '#1d1d1f',
    'headerTextColor': '#f5f5f7',
    'fontFamily': "system-ui, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    'headingFontFamily': "system-ui, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    'radius': '18px',
    'buttonRadius': '980px',
    'shadow': '0 4px 20px rgba(0,0,0,0.08)',
    # Optional typography overrides: empty leaves each block as designed.
    'accentColor': '',
    'headingWeight': '',
    'headingLetterSpacing': '',
    'bodyLineHeight': '',
}
# Filled from another field when missing, so an older theme keeps its look.
_THEME_FALLBACKS = {'headingFontFamily': 'fontFamily', 'accentColor': 'primaryColor'}


def _str(value, default=''):
    return value if isinstance(value, str) else default


def _css_value(value, default=''):
    v = _str(value, default).strip()
    if not v:
        return default
    low = v.lower()
    if 'javascript:' in low or 'expression(' in low or 'url(' in low:
        return default
    return v.replace(';', '').replace('{', '').replace('}', '').replace('<', '').replace('>', '')[:180]


def _control_props(props):
    return {
        'fieldBackgroundColor': _css_value(props.get('fieldBackgroundColor'), '#ffffff'),
        'fieldColor': _css_value(props.get('fieldColor'), '#1d1d1f'),
        'fieldBorderColor': _css_value(props.get('fieldBorderColor'), '#cbd5e1'),
        'fieldBorderWidth': _css_value(props.get('fieldBorderWidth'), '1px'),
        'fieldBorderRadius': _css_value(props.get('fieldBorderRadius'), '8px'),
        'fieldPadding': _css_value(props.get('fieldPadding'), '10px 12px'),
        'fieldHeight': _css_value(props.get('fieldHeight'), '44px'),
        'fieldBoxShadow': _css_value(props.get('fieldBoxShadow'), 'none'),
    }


# Every kind of form field the editor offers (frontend/src/utils/formField.js,
# FIELD_TYPES). A type missing here turned a password field back into a text
# field on the next save.
FIELD_INPUT_TYPES = (
    'text', 'email', 'password', 'number', 'tel', 'url', 'search', 'date', 'time',
    'textarea', 'checkbox', 'radio', 'switch', 'range',
)
# The settings of a field's parts (label, field, placeholder, show/hide
# button, choices, control, help line) that are CSS values.
_FIELD_CSS_PROPS = (
    'labelColor', 'labelFontSize', 'labelFontWeight', 'labelGap',
    'fieldFontSize', 'fieldFocusColor', 'placeholderColor', 'revealColor',
    'choicesGap', 'choiceColor', 'choiceFontSize',
    'accentColor', 'controlSize', 'helpColor', 'helpFontSize',
)


def _number_text(value):
    """A slider bound as the editor keeps it: a number written as text, or ''."""
    v = _str(value).strip()
    return v[:24] if re.fullmatch(r'-?\d+(\.\d+)?', v) else ''


def _field_part_props(props):
    return {
        **{key: _css_value(props.get(key)) for key in _FIELD_CSS_PROPS},
        'required': 'on' if props.get('required') == 'on' else '',
        'revealButton': 'off' if props.get('revealButton') == 'off' else '',
        'choicesDirection': 'row' if props.get('choicesDirection') == 'row' else '',
        'checked': 'on' if props.get('checked') == 'on' else '',
        'rangeMin': _number_text(props.get('rangeMin')),
        'rangeMax': _number_text(props.get('rangeMax')),
        'rangeStep': _number_text(props.get('rangeStep')),
        'rangeValue': _number_text(props.get('rangeValue')),
        'helpText': _str(props.get('helpText'))[:500],
    }


def sanitize_url(value):
    """Return a safe URL, or '' if the value uses a disallowed scheme."""
    v = _str(value).strip()
    if not v:
        return ''
    # Browsers strip C0 control characters before interpreting a URL, so
    # java\nscript: would bypass a naive blocklist. Reject them outright.
    if _URL_CONTROL_CHARS.search(v):
        return ''
    # Anchors and relative/absolute paths are safe.
    if v.startswith('#') or v.startswith('/'):
        return v
    low = v.lower()
    # Allow-listed schemes pass through.
    for ok in ALLOWED_URL_SCHEMES:
        if low.startswith(ok):
            return v
    # If the URL has any scheme at all and it was not allow-listed, drop it.
    # This catches javascript:, data:, vbscript:, custom:, ftp:, etc.
    if _HAS_SCHEME.match(v):
        return ''
    # No scheme at all -> treat as a relative path (e.g. "page.html",
    # "./about", "search?q=site:example.com").
    return v if '://' not in low else ''


# Inline image data URLs are safe ONLY in an <img src> (image bytes can't execute
# scripts — even SVG is rendered in secure static mode), so they are allowed for
# image sources but never for links. Capped so a base64 blob can't bloat the row.
_DATA_IMAGE_RE = re.compile(
    r'^data:image/(png|jpe?g|gif|webp|avif|svg\+xml);base64,[A-Za-z0-9+/\r\n=]+$',
    re.IGNORECASE,
)
_MAX_DATA_IMAGE = MAX_FILE_BYTES  # of base64 text


def sanitize_image_src(value):
    """Like sanitize_url, but also accepts inline data:image/*;base64 images."""
    v = _str(value).strip()
    if not v:
        return ''
    if v[:11].lower() == 'data:image/':
        return v if len(v) <= _MAX_DATA_IMAGE and _DATA_IMAGE_RE.match(v) else ''
    return sanitize_url(v)


def sanitize_styles(styles):
    if not isinstance(styles, dict):
        return {}
    clean = {}
    for key, val in styles.items():
        if key not in ALLOWED_STYLE_KEYS or not isinstance(val, (str, int, float)):
            continue
        sval = str(val)
        low = sval.lower()
        if 'javascript:' in low or 'expression(' in low or 'url(' in low:
            continue
        clean[key] = sval
    return clean


def _optional_link(props):
    """The "Wrap in a link" address of a list, a quote or an alert. Absent until
    the owner sets one, so what these blocks already store does not change and
    their page stays live as it was sent."""
    href = sanitize_url(props.get('href'))
    return {'href': href} if href else {}


# Formatting inside a text or heading block, as runs beside its plain text:
# a piece of text with a few marks, or an inline picture. Never markup; each
# value is checked for what it is. Mirrors frontend/src/utils/richText.js.
MAX_RICH_RUNS = 400
_RICH_UNSAFE = re.compile(r'javascript:|expression\(|url\(|[;{}<>]', re.IGNORECASE)
_RICH_SIZE = re.compile(r'^\d{1,3}(\.\d{1,3})?px$')
_RICH_WEIGHT = re.compile(r'^([1-9]00|bold|normal)$')
_RICH_LINES = ('underline', 'line-through', 'none', 'underline line-through')


def _rich_value(value, limit=200):
    text = str(value).strip() if isinstance(value, (str, int, float)) and not isinstance(value, bool) else ''
    return text if text and len(text) <= limit and not _RICH_UNSAFE.search(text) else ''


def _fraction(value, default, lo, hi):
    n = value if isinstance(value, (int, float)) and not isinstance(value, bool) else default
    if n != n:  # NaN guard
        n = default
    return round(max(lo, min(hi, float(n))), 2)


def sanitize_rich(value):
    """{'rich': runs} for a block that has formatting, {} for one that has none."""
    if not isinstance(value, list) or not value or len(value) > MAX_RICH_RUNS:
        return {}
    runs = []
    for raw in value:
        if not isinstance(raw, dict):
            continue
        run = {}
        href = sanitize_url(raw.get('href'))
        if href:
            run['href'] = href
        if isinstance(raw.get('img'), str):
            src = sanitize_image_src(raw.get('img'))
            if not src:
                continue
            # To the hundredth: a picture a fraction of a pixel too wide
            # breaks a line that fitted.
            run.update({
                'img': src,
                'w': _fraction(raw.get('w'), 16, 1, 4000),
                'h': _fraction(raw.get('h'), 16, 1, 4000),
                'va': _fraction(raw.get('va'), 0, -400, 400),
                'ml': _fraction(raw.get('ml'), -1, -400, 400),
                'mr': _fraction(raw.get('mr'), -1, -400, 400),
                'alt': _str(raw.get('alt'))[:300],
            })
            runs.append(run)
            continue
        if not isinstance(raw.get('t'), str):
            continue
        run['t'] = raw['t'][:5000]
        weight = _rich_value(raw.get('b'), 10)
        if _RICH_WEIGHT.match(weight):
            run['b'] = weight
        if raw.get('i') in ('italic', 'normal'):
            run['i'] = raw['i']
        if raw.get('u') in _RICH_LINES:
            run['u'] = raw['u']
        for key, limit in (('c', 64), ('bg', 64), ('f', 200)):
            kept = _rich_value(raw.get(key), limit)
            if kept:
                run[key] = kept
        if isinstance(raw.get('z'), str) and _RICH_SIZE.match(raw['z']):
            run['z'] = raw['z']
        if raw.get('v') in ('super', 'sub'):
            run['v'] = raw['v']
        runs.append(run)
    return {'rich': runs} if runs else {}


def sanitize_props(ctype, props):
    if not isinstance(props, dict):
        props = {}
    if ctype == 'navbar':
        raw_links = props.get('links')
        links = []
        if isinstance(raw_links, list):
            for link in raw_links:
                if isinstance(link, dict):
                    links.append({
                        'label': _str(link.get('label')),
                        'href': sanitize_url(link.get('href')),
                    })
        nav_layout = props.get('navLayout')
        width_mode = props.get('widthMode')
        # Where the brand and the link group sit in the bar, and how far apart
        # the links are. These were missing from this allowlist, so every save
        # silently threw the user's choice away: the editor showed centred links
        # until the page reloaded, and the published site never saw them at all.
        brand_align = props.get('brandAlign')
        links_align = props.get('linksAlign')
        mobile_nav = props.get('mobileNavMode')
        return {
            'brand': _str(props.get('brand')),
            'links': links,
            'navLayout': nav_layout if nav_layout in ('horizontal', 'centered', 'twoRow', 'vertical') else 'horizontal',
            'brandAlign': brand_align if brand_align in ('left', 'center', 'right') else 'left',
            'linksAlign': links_align if links_align in ('left', 'center', 'right') else 'right',
            'linkGap': _num(props.get('linkGap'), 20, 0, 120),
            'mobileNavMode': mobile_nav if mobile_nav in ('menu', 'stack') else 'menu',
            'widthMode': width_mode if width_mode in ('full', 'boxed') else 'full',
            # Empty runs the brand and links across the whole design column,
            # whatever the artboard width; a number holds them to a strip.
            'contentWidth': _optional_width(props.get('contentWidth')),
        }
    if ctype == 'text':
        return {'text': _str(props.get('text')), 'href': sanitize_url(props.get('href')), **sanitize_rich(props.get('rich'))}
    if ctype == 'heading':
        level = props.get('level')
        return {
            'text': _str(props.get('text')),
            'level': level if level in ('h1', 'h2', 'h3') else 'h2',
            'href': sanitize_url(props.get('href')),
            **sanitize_rich(props.get('rich')),
        }
    if ctype in ('divider', 'spacer'):
        return {}
    if ctype in ('button', 'linkbutton'):
        return {
            'text': _str(props.get('text')),
            'href': sanitize_url(props.get('href')),
            # Optional leading glyph. A slug the client maps to one of its own
            # inline SVGs — never rendered as markup — so a length cap is the
            # only guard it needs.
            'icon': _str(props.get('icon'))[:40],
        }
    if ctype == 'image':
        # Absent until the owner adds one, so what an image stores does not
        # change and its page stays live as it was sent.
        other = sanitize_image_src(props.get('srcOther'))
        return {
            'src': sanitize_image_src(props.get('src')),
            'alt': _str(props.get('alt')),
            'href': sanitize_url(props.get('href')),
            **({'srcOther': other} if other else {}),
        }
    if ctype == 'section':
        # A text band is five fields, not one. Rebuilding only `heading` here
        # silently dropped the eyebrow, the body copy and the call-to-action on
        # every save — including the body copy a freshly dropped band ships
        # with — and the loss only surfaced on the next load.
        return {
            'eyebrow': _str(props.get('eyebrow')),
            'heading': _str(props.get('heading')),
            'text': _str(props.get('text')),
            'buttonText': _str(props.get('buttonText')),
            'buttonHref': sanitize_url(props.get('buttonHref')),
        }
    if ctype == 'region':
        return {'contentWidth': _num(props.get('contentWidth'), 980, 320, 4000)}
    if ctype == 'card':
        return {
            'title': _str(props.get('title')),
            'text': _str(props.get('text')),
            'href': sanitize_url(props.get('href')),
        }
    if ctype == 'list':
        return {
            'text': _str(props.get('text')),
            'ordered': '1' if props.get('ordered') else '',
            **_optional_link(props),
        }
    if ctype == 'quote':
        return {'text': _str(props.get('text')), 'author': _str(props.get('author')), **_optional_link(props)}
    if ctype == 'badge':
        return {'text': _str(props.get('text')), 'href': sanitize_url(props.get('href'))}
    if ctype == 'icon':
        return {
            'name': _str(props.get('name'))[:40],
            'href': sanitize_url(props.get('href')),
            # The accessible label the export writes into role="img"/aria-label.
            # Dropping it here quietly undid the only a11y control this
            # component has.
            'label': _str(props.get('label'))[:120],
        }
    if ctype == 'input':
        itype = props.get('inputType')
        return {
            'label': _str(props.get('label')),
            'placeholder': _str(props.get('placeholder')),
            'inputType': itype if itype in FIELD_INPUT_TYPES else 'text',
            # The choices of a choice list.
            'options': _str(props.get('options')),
            **_control_props(props),
            **_field_part_props(props),
        }
    if ctype == 'select':
        return {
            'label': _str(props.get('label')),
            'options': _str(props.get('options')),
            'placeholder': _str(props.get('placeholder')),
            **_control_props(props),
            **_field_part_props(props),
        }
    if ctype == 'themeToggle':
        # The site's light/dark switch: its text is also its spoken name. The
        # three-way one is absent until chosen, so what a switch already stores
        # does not change, and the page stays live as it was sent.
        three = {'states': 'three'} if props.get('states') == 'three' else {}
        names = {key: _str(props.get(key))[:80] for key in ('lightLabel', 'darkLabel', 'deviceLabel') if props.get(key)}
        return {
            'label': _str(props.get('label'))[:80],
            'showLabel': 'on' if props.get('showLabel') == 'on' else '',
            **three,
            **names,
        }
    if ctype == 'alert':
        variant = props.get('variant')
        return {
            'text': _str(props.get('text')),
            'variant': variant if variant in ('success', 'info', 'warning', 'danger') else 'info',
            'icon': _str(props.get('icon'))[:40],
            **_optional_link(props),
        }
    if ctype == 'accordion':
        return {'title': _str(props.get('title')), 'text': _str(props.get('text'))}
    if ctype == 'container':
        # Auto-layout: 'free' keeps the classic absolute mini-canvas; the flow
        # modes make the container lay its children out with flex/grid so they
        # reflow responsively. Extra keys ride along harmlessly on free ones.
        flow = props.get('flow')
        align = props.get('align')
        justify = props.get('justify')
        out = {
            'flow': flow if flow in ('free', 'column', 'row', 'grid') else 'free',
            'align': align if align in ('start', 'center', 'end', 'stretch') else 'stretch',
            'justify': justify
            if justify in ('start', 'center', 'end', 'between', 'around')
            else 'start',
            'gap': _num(props.get('gap'), 16, 0, 200),
            'cols': _num(props.get('cols'), 3, 1, 12),
            'wrap': bool(props.get('wrap')),
        }
        # A free container whose blocks stand at their own phone layout on a
        # phone instead of its desktop drawing scaled down (containerChildKey
        # in frontend/src/utils/containerFit.js). Written only when on, so
        # every other container is stored as before.
        if props.get('phoneLayout') is True:
            out['phoneLayout'] = True
        return out
    if ctype == 'html':
        code = _str(props.get('code'))[:MAX_HTML_EMBED]
        # Only literal `</script` is escaped — the embed runs inside its own
        # sandboxed iframe at render time, which is what enforces isolation.
        code = re.sub(r'</\s*script', '<\\/script', code, flags=re.IGNORECASE)
        out = {'code': code}
        # Palette metadata drives the client's fill-mode and content scaling
        # (componentBoxScale); without it a reloaded embed re-scales against
        # the palette default and the box no longer hugs the content. Slugs
        # and clamped numbers only — never rendered as markup.
        # Where a shared block came from. Not decoration: without it a
        # takedown cannot find the copies already sitting in people's sites.
        shared_from = props.get('_sharedFrom')
        if isinstance(shared_from, int) and 0 < shared_from < 2 ** 31:
            out['_sharedFrom'] = shared_from
        for key in ('_paletteType', '_paletteVariant'):
            val = props.get(key)
            if isinstance(val, str) and PALETTE_SLUG_RE.match(val):
                out[key] = val
        # Set once the user hand-sizes the box, so the client's auto-fit stops
        # overriding their size. Must survive a save or the box would silently
        # snap back to hugging the content on the next reload.
        if props.get('_boxManual') is True:
            out['_boxManual'] = True
        # Embeds placed since the site font existed start in it; older boxes
        # were sized around the browser's default font and keep it. Must
        # survive a save or a reloaded embed would switch fonts and re-wrap.
        if props.get('_siteFont') is True:
            out['_siteFont'] = True
        # The block's measured height on the phone (it re-wraps taller when
        # narrowed there) and a key of what it was measured from. Without it a
        # reloaded page cuts the second line off until it is measured again.
        phone = props.get('_phoneH')
        if isinstance(phone, dict) and isinstance(phone.get('key'), str) and re.fullmatch(r'[a-z0-9]{1,16}', phone['key']):
            w = _num(phone.get('w'), 0, 0, 1200)
            h = _num(phone.get('h'), 0, 0, MAX_LAYOUT_H)
            if w >= 8 and h >= 8:
                out['_phoneH'] = {'w': w, 'h': h, 'key': phone['key']}
        base = props.get('_baseSize')
        if isinstance(base, dict):
            w = _num(base.get('w'), 0, 0, MAX_LAYOUT_W)
            h = _num(base.get('h'), 0, 0, MAX_LAYOUT_H)
            if w >= 8 and h >= 8:
                out['_baseSize'] = {'w': w, 'h': h}
        # Appearance overrides (Properties panel): plain CSS values that the
        # client injects into the embed's own style tag. _css_value strips
        # ;{}<> so a value can never escape that tag.
        for key in ('tweakBackground', 'tweakTextColor', 'tweakAccent', 'tweakFont', 'tweakPadding'):
            val = _css_value(props.get(key), '')
            if val:
                out[key] = val[:120]
        align = props.get('tweakAlign')
        if align in ('left', 'center', 'right'):
            out['tweakAlign'] = align
        zoom = props.get('tweakZoom')
        if isinstance(zoom, str) and re.match(r'^[0-2](\.\d{1,2})?$', zoom):
            out['tweakZoom'] = zoom
        # Locked frame shape for image embeds (square / circle); anything else
        # is treated as the original free shape and dropped.
        if props.get('shape') in ('square', 'circle'):
            out['shape'] = props['shape']
        return out
    if ctype == 'tabs':
        raw_tabs = props.get('tabs')
        tabs = []
        seen_ids = set()
        if isinstance(raw_tabs, list):
            for t in raw_tabs[:MAX_TABS]:
                if not isinstance(t, dict):
                    continue
                tid = _str(t.get('id'))
                if not TAB_ID_RE.match(tid) or tid in seen_ids:
                    continue
                seen_ids.add(tid)
                tabs.append({'id': tid, 'label': _str(t.get('label'))[:60]})
        if not tabs:
            tabs = [{'id': 't1', 'label': 'Tab one'}]
        active = _str(props.get('activeId'))
        if active not in seen_ids and tabs:
            active = tabs[0]['id']
        return {
            'tabs': tabs,
            'activeId': active,
            'tabBackgroundColor': _css_value(props.get('tabBackgroundColor'), 'transparent'),
            'tabTextColor': _css_value(props.get('tabTextColor'), '#6b7280'),
            'activeTabBackgroundColor': _css_value(props.get('activeTabBackgroundColor'), 'transparent'),
            'activeTabColor': _css_value(props.get('activeTabColor'), '#1d1d1f'),
            'activeTabBorderColor': _css_value(props.get('activeTabBorderColor'), '#2563eb'),
            'tabBorderRadius': _css_value(props.get('tabBorderRadius'), '0px'),
            'tabPadding': _css_value(props.get('tabPadding'), '8px 14px'),
            'tabGap': _css_value(props.get('tabGap'), '4px'),
            'tablistBackgroundColor': _css_value(props.get('tablistBackgroundColor'), 'transparent'),
            'tablistBorderColor': _css_value(props.get('tablistBorderColor'), '#e5e7eb'),
            'tablistPadding': _css_value(props.get('tablistPadding'), '0'),
            'panelBackgroundColor': _css_value(props.get('panelBackgroundColor'), 'transparent'),
            'panelBorderColor': _css_value(props.get('panelBorderColor'), 'transparent'),
            'panelBorderRadius': _css_value(props.get('panelBorderRadius'), '0px'),
            'panelPadding': _css_value(props.get('panelPadding'), '0'),
        }
    return {}


def _optional_width(value):
    """A width the user may leave empty: '' stays '' (no limit)."""
    if value is None or (isinstance(value, str) and not value.strip()):
        return ''
    return _num(value, 980, 320, 4000)


def _num(value, default, lo, hi):
    # The editor's px field writes its unit ("1200px"); float() refused it, and
    # every save put the default back in place of what the user typed.
    if isinstance(value, str) and value.strip().lower().endswith('px'):
        value = value.strip()[:-2]
    try:
        n = float(value)
    except (TypeError, ValueError):
        n = default
    if n != n:  # NaN guard
        n = default
    return round(max(lo, min(hi, n)))


REVEAL_TYPES = (
    'none',
    'fade', 'fade-up', 'fade-down',
    'slide-left', 'slide-right',
    'zoom', 'zoom-out',
    'flip', 'rotate', 'blur', 'bounce', 'wipe',
)
HOVER_TYPES = ('none', 'lift', 'grow', 'glow', 'sink', 'tilt')
SPEED_TYPES = ('fast', 'normal', 'slow')


# What a page shows only once something shows it (a chapter, the steps of a
# solution, an answer): a block is shown while every key in its `shownBy` is
# on; a page lists the keys that are off when it opens (`hiddenKeys`) and its
# parts (chapters), and a click on a block runs its `onClick` actions on keys.
# Mirrors frontend/src/utils/pageShow.js.
SHOW_KEY_RE = re.compile(r'^[a-z0-9_-]{1,40}$')
SHOW_ACTIONS = ('show', 'hide', 'toggle', 'next', 'prev')
MAX_SHOWN_BY = 16
MAX_ACTIONS = 8
MAX_ACTION_KEYS = 400
MAX_PAGE_KEYS = 20000
MAX_PARTS = 100


def _show_keys(value, limit):
    if not isinstance(value, list):
        return []
    out, seen = [], set()
    for key in value:
        if isinstance(key, str) and SHOW_KEY_RE.fullmatch(key) and key not in seen:
            seen.add(key)
            out.append(key)
            if len(out) >= limit:
                break
    return out


def sanitize_show_actions(value):
    if not isinstance(value, list):
        return []
    out = []
    for item in value[:MAX_ACTIONS]:
        if not isinstance(item, dict) or item.get('do') not in SHOW_ACTIONS:
            continue
        keys = _show_keys(item.get('keys'), MAX_ACTION_KEYS)
        if keys:
            action = {'do': item['do'], 'keys': keys}
            allowed = set(keys)
            quiet = [key for key in _show_keys(item.get('quietKeys'), MAX_ACTION_KEYS) if key in allowed]
            if quiet:
                action['quietKeys'] = quiet
            out.append(action)
    return out


def sanitize_show_rooms(value):
    """The room each key's element took, on the block standing for it:
    [key, from the element's top to the block's, room], in pixels."""
    if not isinstance(value, list):
        return []
    out = []
    for item in value:
        if not isinstance(item, list) or len(item) != 3 or not isinstance(item[0], str) or not SHOW_KEY_RE.fullmatch(item[0]):
            continue
        if isinstance(item[1], bool) or isinstance(item[2], bool):
            continue
        if not isinstance(item[1], (int, float)) or not isinstance(item[2], (int, float)):
            continue
        out.append([item[0], _fraction(item[1], 0, 0, 100000), _fraction(item[2], 0, 0, 100000)])
        if len(out) >= MAX_SHOWN_BY:
            break
    return out


def sanitize_page_parts(value):
    if not isinstance(value, list):
        return []
    out, seen = [], set()
    for item in value:
        if not isinstance(item, dict):
            continue
        key = item.get('key')
        if not isinstance(key, str) or not SHOW_KEY_RE.fullmatch(key) or key in seen:
            continue
        seen.add(key)
        out.append({'key': key, 'label': _str(item.get('label'))[:80]})
        if len(out) >= MAX_PARTS:
            break
    return out


def _step_entrance(value):
    if not isinstance(value, dict):
        return None
    clean = {}
    for key, low, high in [('fromOpacity', 0, 1), ('fromY', -120, 120), ('durationMs', 0, 10000)]:
        number = value.get(key)
        if type(number) not in (int, float) or not low <= number <= high:
            return None
        clean[key] = number
    easing = value.get('easing')
    if clean['durationMs'] == 0 or easing not in ('linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out'):
        return None
    delay = value.get('delayMs', 0)
    if type(delay) not in (int, float) or not 0 <= delay <= 2000:
        return None
    if delay:
        clean['delayMs'] = delay
    return {**clean, 'easing': easing}


def sanitize_shared_props(props):
    if not isinstance(props, dict):
        return {}
    clean = {}
    shown_by = _show_keys(props.get('shownBy'), MAX_SHOWN_BY)
    # A line can inherit its reveal from a parent without a key of its own.
    entrance = _step_entrance(props.get('showEntrance'))
    if entrance:
        clean['showEntrance'] = entrance
    if shown_by:
        clean['shownBy'] = shown_by
        rooms = sanitize_show_rooms(props.get('rooms'))
        if rooms:
            clean['rooms'] = rooms
            # The same on a phone, where it is not the same.
            phone_rooms = sanitize_show_rooms(props.get('roomsMobile'))
            if phone_rooms:
                clean['roomsMobile'] = phone_rooms
    on_click = sanitize_show_actions(props.get('onClick'))
    if on_click:
        clean['onClick'] = on_click
    dock_x = props.get('dockX')
    if dock_x in ('auto', 'left', 'center', 'right', 'stretch'):
        clean['dockX'] = dock_x
    # Before the early return below: it applies to every block, pinned or not.
    # Missing here, every save would drop it and each #about link would go dead
    # again on the next load.
    anchor = props.get('anchor')
    if isinstance(anchor, str) and ANCHOR_RE.match(anchor) and anchor != 'top':
        clean['anchor'] = anchor
    # A block sized by hand fits its box ('box'), or was told not to ('off');
    # see frontend/src/utils/boxFit.js. Missing here, a reload would put every
    # resized block back to clipping or floating in its box.
    fit = props.get('fit')
    if fit in ('box', 'off'):
        clean['fit'] = fit
    # Motion (scroll-reveal + hover). Cross-type, so it lives here rather than in
    # every per-type branch; slugs + a clamped delay only, so a save can't smuggle
    # markup or an unbounded value through. Only stored when set, to keep legacy
    # schemas byte-identical.
    anim_in = props.get('animIn')
    if anim_in in REVEAL_TYPES and anim_in != 'none':
        clean['animIn'] = anim_in
        anim_speed = props.get('animSpeed')
        clean['animSpeed'] = anim_speed if anim_speed in SPEED_TYPES else 'normal'
        clean['animDelay'] = _num(props.get('animDelay'), 0, 0, 3000)
    anim_hover = props.get('animHover')
    if anim_hover in HOVER_TYPES and anim_hover != 'none':
        clean['animHover'] = anim_hover
    mode = props.get('scrollBehavior')
    if mode not in ('fixed', 'sticky'):
        return clean
    pin_y = props.get('pinY')
    pin_x = props.get('pinX')
    clean.update({
        'scrollBehavior': mode,
        'pinY': pin_y if pin_y in ('top', 'bottom') else 'top',
        'pinX': pin_x if pin_x in ('left', 'center', 'right') else 'left',
        'pinOffsetY': _num(props.get('pinOffsetY'), 0, -20000, 20000),
        'pinOffsetX': _num(props.get('pinOffsetX'), 0, -20000, 20000),
        'pinZIndex': _num(props.get('pinZIndex'), 100 if mode == 'fixed' else 20, 0, 2147483647),
    })
    # A fixed block that runs down the whole screen (a side menu); see
    # pinnedLayoutStyle in frontend/src/components/renderer/layout.js.
    if mode == 'fixed' and props.get('pinHeight') == 'full':
        clean['pinHeight'] = 'full'
    return clean


def sanitize_layout(layout):
    """Free-canvas position and size, clamped to sane bounds."""
    if not isinstance(layout, dict):
        layout = {}
    return {
        'x': _num(layout.get('x'), 0, 0, MAX_LAYOUT_X),
        'y': _num(layout.get('y'), 0, 0, MAX_LAYOUT_Y),
        'w': _num(layout.get('w'), 200, 8, MAX_LAYOUT_W),
        'h': _num(layout.get('h'), 80, 4, MAX_LAYOUT_H),
    }


def sanitize_component(comp, depth=0):
    if not isinstance(comp, dict):
        raise serializers.ValidationError('Each component must be an object.')
    ctype = comp.get('type')
    if ctype not in ALLOWED_COMPONENT_TYPES:
        raise serializers.ValidationError(f'Unsupported component type: {ctype!r}')
    cid = comp.get('id')
    if not isinstance(cid, str) or not cid:
        raise serializers.ValidationError('Each component needs a non-empty string id.')
    clean_props = sanitize_props(ctype, comp.get('props'))
    clean_props.update(sanitize_shared_props(comp.get('props')))
    clean = {
        'id': cid,
        'type': ctype,
        'props': clean_props,
        'styles': sanitize_styles(comp.get('styles')),
        'layout': sanitize_layout(comp.get('layout')),
        # Separate mobile breakpoint position/size and per-breakpoint visibility.
        'mobileLayout': sanitize_layout(comp.get('mobileLayout')),
        'hidden': bool(comp.get('hidden')),
        'hiddenMobile': bool(comp.get('hiddenMobile')),
    }
    # Per-breakpoint style overrides (edited while the Mobile viewport is
    # active): a partial style dict merged over `styles` on phones. Same
    # whitelist as the base styles; omitted entirely when empty so legacy
    # schemas stay byte-identical.
    styles_mobile = sanitize_styles(comp.get('stylesMobile'))
    if styles_mobile:
        clean['stylesMobile'] = styles_mobile
    # Containers / tabs hold nested components (children), recursively cleaned
    # with a depth + count cap. Invalid children are dropped instead of failing
    # the save. Tabs children also carry an optional tabId pointing at one of
    # the tabs declared on the parent.
    if ctype in PARENT_TYPES:
        children = comp.get('children')
        clean_children = []
        valid_tab_ids = (
            {t['id'] for t in clean['props'].get('tabs', [])}
            if ctype == 'tabs'
            else None
        )
        fallback_tab = (
            clean['props']['tabs'][0]['id']
            if ctype == 'tabs' and clean['props'].get('tabs')
            else None
        )
        if depth < MAX_NESTING_DEPTH and isinstance(children, list):
            for ch in children[:MAX_CHILDREN]:
                try:
                    cleaned_child = sanitize_component(ch, depth + 1)
                except serializers.ValidationError:
                    continue
                if ctype == 'tabs':
                    raw_tab_id = (
                        ch.get('tabId')
                        or (ch.get('props', {}).get('tabId') if isinstance(ch.get('props'), dict) else None)
                        if isinstance(ch, dict)
                        else None
                    )
                    tab_id = _str(raw_tab_id)
                    if tab_id not in valid_tab_ids:
                        tab_id = fallback_tab
                    cleaned_child['tabId'] = tab_id
                clean_children.append(cleaned_child)
        clean['children'] = clean_children
    return clean


_LANGUAGE_TAG = re.compile(r'^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$')


def sanitize_language(value, default='en'):
    """A BCP 47 language tag, or the default when the shape is not one."""
    tag = _str(value).strip()
    return tag if _LANGUAGE_TAG.match(tag) else default


def sanitize_hex_color(value, default=''):
    """A #rgb/#rrggbb(aa) value — used where the colour goes into an attribute."""
    v = _str(value).strip()
    return v if re.match(r'^#[0-9a-fA-F]{3,8}$', v) else default


def sanitize_color(value, default='#ffffff'):
    """A CSS color string with dangerous values stripped."""
    v = _str(value).strip()
    if not v:
        return default
    low = v.lower()
    if 'javascript:' in low or 'url(' in low or 'expression(' in low:
        return default
    return v[:64]


def sanitize_theme_value(value, default):
    v = _str(value).strip()
    if not v:
        return default
    low = v.lower()
    if 'javascript:' in low or 'url(' in low or 'expression(' in low:
        return default
    return v.replace(';', '').replace('{', '').replace('}', '').replace('<', '').replace('>', '')[:180]


def sanitize_theme(theme):
    if not isinstance(theme, dict):
        theme = {}
    cleaned = {
        key: sanitize_theme_value(theme.get(key), default)
        for key, default in DEFAULT_THEME.items()
    }
    for key, source in _THEME_FALLBACKS.items():
        if not str(theme.get(key) or '').strip():
            cleaned[key] = cleaned[source]
    return cleaned


# A Google Fonts family as its stylesheet address names it, with the weights
# asked for: "Source Sans 3:wght@400;600". It is written into that address
# and nowhere else. Mirrors PAGE_FONT_SPEC and MAX_PAGE_FONTS in
# frontend/src/utils/googleFonts.js.
_PAGE_FONT_RE = re.compile(r'^[A-Za-z0-9 ]{1,60}(?::[a-z,]{1,12}@[0-9;,.]{1,120})?$')
MAX_PAGE_FONTS = 8


def sanitize_page_fonts(value):
    if not isinstance(value, list):
        return []
    return [spec for spec in value if isinstance(spec, str) and _PAGE_FONT_RE.match(spec)][:MAX_PAGE_FONTS]


# Fonts a site carries inside itself: @font-face rules whose font files are
# data: URIs inside the rule. Nothing else is kept from the text. Mirrors
# frontend/src/utils/fontFaces.js.
MAX_FONT_FACES = MAX_FILE_BYTES
_FONT_FACE_RE = re.compile(r'@font-face\s*\{[^{}]*\}', re.IGNORECASE)
_FONT_FACE_BAD = re.compile(r'[<>]|javascript:|expression\(|@import', re.IGNORECASE)
_FONT_FACE_URL = re.compile(r'url\(\s*["\']?([^)"\']*)', re.IGNORECASE)
_FONT_FACE_FAMILY = re.compile(r'font-family\s*:\s*["\']?[^;"\'}]+', re.IGNORECASE)


def sanitize_font_faces(value):
    if not isinstance(value, str) or not value:
        return ''
    kept = []
    size = 0
    for rule in _FONT_FACE_RE.findall(value):
        if _FONT_FACE_BAD.search(rule) or not _FONT_FACE_FAMILY.search(rule):
            continue
        if not all(re.match(r'data:(font|application)/', url.strip(), re.IGNORECASE) for url in _FONT_FACE_URL.findall(rule)):
            continue
        if size + len(rule) > MAX_FONT_FACES:
            continue
        size += len(rule)
        kept.append(rule)
    return '\n'.join(kept)


def sanitize_custom_css(value):
    css = _str(value)[:20000]
    css = re.sub(r'</style', '<\\/style', css, flags=re.IGNORECASE)
    css = re.sub(r'<\s*script', '', css, flags=re.IGNORECASE)
    css = css.replace('<', '').replace('>', '')
    css = re.sub(r'javascript:', '', css, flags=re.IGNORECASE)
    return css


# Custom JS runs inside a sandboxed iframe on the public site (allow-scripts
# WITHOUT allow-same-origin → opaque origin, no access to the visitor's session
# or this app), so we don't need to scrub the body. Two safety nets we DO keep:
#   - Cap length so the saved schema can't bloat the DB.
#   - Escape literal </script so the embedded code can't break out of the
#     <script>…</script> tag it's wrapped in at render time.
def sanitize_custom_js(value):
    js = _str(value)[:50000]
    js = re.sub(r'</\s*script', '<\\/script', js, flags=re.IGNORECASE)
    return js


def _page_html(value):
    """Per-page HTML document (multi-page HTML sites): free-form string with
    the same trust model and size cap as Site.html — it is only ever rendered
    inside sandboxed iframes without allow-same-origin."""
    if not isinstance(value, str):
        return ''
    if text_bytes(value) > MAX_FILE_BYTES:
        raise serializers.ValidationError('Page HTML is too large (max 100 MB).')
    return value


# The colours a site switches to when a visitor picks its other palette (see
# frontend/src/utils/colorMode.js). Only colours: the fonts and shapes stay.
COLOR_MODE_ROLES = (
    'backgroundColor', 'surfaceColor', 'softColor', 'headerColor', 'headerTextColor',
    'textColor', 'mutedColor', 'borderColor', 'primaryColor', 'buttonTextColor', 'accentColor',
)
COLOR_MODE_STARTS = ('light', 'dark', 'system')


def sanitize_color_mode(value):
    """The other palette as hex colours, and what the site opens in.

    A colour that is not a plain hex value is left out rather than defaulted:
    the editor fills a missing one from its own suggestion. `start` stays absent
    until the owner chooses, so what a site already stores does not change.
    """
    if not isinstance(value, dict):
        return None
    theme = value.get('theme') if isinstance(value.get('theme'), dict) else {}
    colors = {role: sanitize_hex_color(theme.get(role)) for role in COLOR_MODE_ROLES}
    start = value.get('start') if value.get('start') in COLOR_MODE_STARTS else None
    return {
        'theme': {role: color for role, color in colors.items() if color},
        'followDevice': start == 'system' if start else value.get('followDevice') is True,
        **({'start': start} if start else {}),
    }


def _clean_page_fields(page, *, clean_html, clean_html_backup, clean_components):
    # A page that keeps its own theme ("This page only") carries it here;
    # one that follows the site theme has no key at all.
    own_theme = {'theme': sanitize_theme(page['theme'])} if isinstance(page.get('theme'), dict) else {}
    # Identity disambiguates presets that share the same dimensions.
    # Old pages keep their original shape and continue to use dimensions.
    preset_ids = {
        key: value
        for key in ('canvasPresetId', 'mobilePresetId')
        if re.fullmatch(r'[a-z0-9:-]{1,50}', (value := _str(page.get(key))))
    }
    return {
        **own_theme,
        **preset_ids,
        'id': _str(page.get('id'), 'page'),
        'name': _str(page.get('name'), 'Page')[:80],
        # Optional organizational folder label (shown in the editor's page tree).
        'folder': _str(page.get('folder'))[:80],
        # Search + social metadata. Clipped to the lengths Google and the
        # link-preview scrapers actually read, so an over-long value is
        # stored the way it will be shown rather than silently truncated
        # later. The image goes through the same allowlist as any user image.
        'seoTitle': _str(page.get('seoTitle'))[:70],
        'seoDescription': _str(page.get('seoDescription'))[:200],
        'seoImage': sanitize_image_src(page.get('seoImage')),
        # Any well-formed BCP 47 tag, not a fixed pair: the editor offers a
        # long list and a site may legitimately carry one we never listed.
        # Shape is what matters — the value lands in lang="".
        'language': sanitize_language(page.get('language')),
        # '' means "follow the language"; the writers resolve it.
        'direction': page.get('direction') if page.get('direction') in ('ltr', 'rtl') else '',
        'themeColor': sanitize_hex_color(page.get('themeColor')),
        'smoothScroll': bool(page.get('smoothScroll')),
        'canonicalUrl': sanitize_url(page.get('canonicalUrl'))[:500],
        'noIndex': bool(page.get('noIndex')),
        # Editor preview chrome: preserved independently from published
        # HTML, with an opt-out only when the client explicitly sends false.
        'showScrollIndicator': page.get('showScrollIndicator') is not False,
        'background': sanitize_color(page.get('background')),
        'backgroundMobile': sanitize_color(page.get('backgroundMobile')),
        # Per-breakpoint artboard width + optional "fold" (visible-screen) guide.
        'canvasWidth': _num(page.get('canvasWidth'), 1000, 320, 4000),
        'canvasFold': _num(page.get('canvasFold'), 0, 0, 20000),
        'mobileWidth': _num(page.get('mobileWidth'), 390, 240, 1200),
        'mobileFold': _num(page.get('mobileFold'), 0, 0, 20000),
        'mobileManual': bool(page.get('mobileManual')),
        'flowMode': bool(page.get('flowMode')),
        # Which editor a page opens in. Derived from `html` when absent
        # (old data), but stored explicitly so an HTML page whose document
        # has been emptied does not silently turn back into a component
        # canvas on the next load.
        'mode': 'html' if page.get('mode') == 'html' or clean_html.strip() else 'empty',
        # Multi-page HTML sites keep one full document per page.
        'html': clean_html,
        # The document a page had before its owner turned it into a
        # canvas: the way back. Never rendered from here; the editor moves
        # it into `html` when the owner goes back.
        'htmlBackup': clean_html_backup,
        # Web fonts the page loads beside its theme's (a page that came
        # from an HTML document keeps the ones that document loaded).
        'fonts': sanitize_page_fonts(page.get('fonts')),
        # Absent on a page that shows everything it has, so older pages
        # stay byte-identical.
        **({'hiddenKeys': hidden_keys} if (hidden_keys := _show_keys(page.get('hiddenKeys'), MAX_PAGE_KEYS)) else {}),
        **({'parts': parts} if (parts := sanitize_page_parts(page.get('parts'))) else {}),
        'components': clean_components,
    }


def _clean_single_page(page):
    if not isinstance(page, dict):
        raise serializers.ValidationError('Each page must be an object.')
    comps = page.get('components', [])
    if not isinstance(comps, list):
        raise serializers.ValidationError('Page "components" must be an array.')
    return _clean_page_fields(
        page,
        clean_html=_page_html(page.get('html')),
        clean_html_backup=_page_html(page.get('htmlBackup')),
        clean_components=[sanitize_component(c) for c in comps],
    )


def _unique_by_id(items):
    by_id = {}
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        item_id = item.get('id')
        if not isinstance(item_id, str) or not item_id:
            continue
        by_id[item_id] = None if item_id in by_id else item
    return by_id


def validate_and_clean_schema(schema):
    """Validate the overall structure and return a fully sanitized copy."""
    if not isinstance(schema, dict):
        raise serializers.ValidationError('Schema must be an object.')
    pages = schema.get('pages')
    if not isinstance(pages, list) or not pages:
        raise serializers.ValidationError('Schema must contain a non-empty "pages" array.')
    clean_pages = [_clean_single_page(page) for page in pages]
    color_mode = sanitize_color_mode(schema.get('colorMode'))
    font_faces = sanitize_font_faces(schema.get('fontFaces'))
    return {
        'theme': sanitize_theme(schema.get('theme')),
        # Absent until the owner sets the other palette, so older schemas stay
        # byte-identical.
        **({'colorMode': color_mode} if color_mode else {}),
        'customCss': sanitize_custom_css(schema.get('customCss')),
        'customJs': sanitize_custom_js(schema.get('customJs')),
        # Absent until a document that carries its own fonts is turned into
        # canvas pages, so older schemas stay byte-identical.
        **({'fontFaces': font_faces} if font_faces else {}),
        'pages': clean_pages,
    }


def apply_schema_patch(existing_schema, patch):
    """Merge a revision-guarded delta patch into an already-stored schema.

    Unchanged pages, htmlBackups and components are reused from `existing_schema`
    without re-uploading or re-sanitizing multi-megabyte blobs on every save,
    while every newly supplied field or component goes through the exact same
    sanitizers as `validate_and_clean_schema`.
    """
    if not isinstance(patch, dict):
        raise serializers.ValidationError('schema_patch must be an object.')
    page_ops = patch.get('pages')
    if not isinstance(page_ops, list) or not page_ops:
        raise serializers.ValidationError('schema_patch must contain a non-empty "pages" array.')

    existing = existing_schema if isinstance(existing_schema, dict) else {}
    existing_pages = _unique_by_id(existing.get('pages'))
    clean_pages = []

    for entry in page_ops:
        if not isinstance(entry, dict):
            raise serializers.ValidationError('Each page entry in schema_patch must be an object.')
        op = entry.get('op')
        if op == 'keep':
            page_id = entry.get('id')
            prev_page = existing_pages.get(page_id) if isinstance(page_id, str) else None
            if prev_page is None:
                raise serializers.ValidationError('Unknown page id in schema_patch.')
            clean_pages.append(_clean_page_fields(
                prev_page,
                clean_html=prev_page.get('html') if isinstance(prev_page.get('html'), str) else '',
                clean_html_backup=prev_page.get('htmlBackup') if isinstance(prev_page.get('htmlBackup'), str) else '',
                clean_components=prev_page.get('components') if isinstance(prev_page.get('components'), list) else [],
            ))
        elif op == 'full':
            clean_pages.append(_clean_single_page(entry.get('page')))
        elif op == 'patch':
            page_id = entry.get('id')
            prev_page = existing_pages.get(page_id) if isinstance(page_id, str) else None
            if prev_page is None:
                raise serializers.ValidationError('Unknown page id in schema_patch.')
            meta = entry.get('meta')
            if meta is not None and not isinstance(meta, dict):
                raise serializers.ValidationError('Patched page "meta" must be an object.')
            merged_meta = meta if isinstance(meta, dict) else prev_page
            clean_html = (
                _page_html(entry.get('html'))
                if 'html' in entry
                else (prev_page.get('html') if isinstance(prev_page.get('html'), str) else '')
            )
            clean_html_backup = (
                _page_html(entry.get('htmlBackup'))
                if 'htmlBackup' in entry
                else (prev_page.get('htmlBackup') if isinstance(prev_page.get('htmlBackup'), str) else '')
            )
            if 'components' not in entry:
                clean_components = prev_page.get('components') if isinstance(prev_page.get('components'), list) else []
            else:
                comp_ops = entry.get('components')
                if not isinstance(comp_ops, list):
                    raise serializers.ValidationError('Patched page "components" must be an array.')
                prev_comps = _unique_by_id(prev_page.get('components'))
                clean_components = []
                for item in comp_ops:
                    if not isinstance(item, dict):
                        raise serializers.ValidationError('Each component patch entry must be an object.')
                    if 'keep' in item and 'set' not in item:
                        cid = item.get('keep')
                        kept = prev_comps.get(cid) if isinstance(cid, str) else None
                        if kept is None:
                            raise serializers.ValidationError('Unknown component id in schema_patch.')
                        clean_components.append(kept)
                    elif 'set' in item and 'keep' not in item:
                        clean_components.append(sanitize_component(item.get('set')))
                    else:
                        raise serializers.ValidationError('Component patch entry must specify "keep" or "set".')
            clean_pages.append(_clean_page_fields(
                {**merged_meta, 'id': page_id},
                clean_html=clean_html,
                clean_html_backup=clean_html_backup,
                clean_components=clean_components,
            ))
        else:
            raise serializers.ValidationError('Invalid page operation in schema_patch.')

    theme = sanitize_theme(patch['theme'] if 'theme' in patch else existing.get('theme'))
    color_mode = (
        sanitize_color_mode(patch.get('colorMode'))
        if 'colorMode' in patch
        else (existing.get('colorMode') if isinstance(existing.get('colorMode'), dict) else None)
    )
    custom_css = (
        sanitize_custom_css(patch.get('customCss'))
        if 'customCss' in patch
        else (existing.get('customCss') if isinstance(existing.get('customCss'), str) else '')
    )
    custom_js = (
        sanitize_custom_js(patch.get('customJs'))
        if 'customJs' in patch
        else (existing.get('customJs') if isinstance(existing.get('customJs'), str) else '')
    )
    font_faces = (
        sanitize_font_faces(patch.get('fontFaces'))
        if 'fontFaces' in patch
        else (existing.get('fontFaces') if isinstance(existing.get('fontFaces'), str) else '')
    )
    return {
        'theme': theme,
        **({'colorMode': color_mode} if color_mode else {}),
        'customCss': custom_css,
        'customJs': custom_js,
        **({'fontFaces': font_faces} if font_faces else {}),
        'pages': clean_pages,
    }


# ---------------------------------------------------------------------------
# Shared components
# ---------------------------------------------------------------------------
#
# The client extracts a block and refuses anything with behaviour in it. This
# repeats that refusal on the server, because "the client already checked" is
# not a security control — the request is just JSON and anyone can post it.
#
# Refuse, do not strip. A block that silently loses its <form action> behaves
# differently for the person who shared it than for the person who takes it,
# and the author never finds out.

MAX_SHARED_HTML = 64 * 1024
MAX_SHARED_CSS = 64 * 1024

_SCRIPT_TAG_RE = re.compile(r'<\s*(script|iframe|object|embed|link|meta)\b', re.IGNORECASE)
_HANDLER_RE = re.compile(r'<[^>]*\son[a-z]+\s*=', re.IGNORECASE)
_BAD_URL_RE = re.compile(r'\b(?:href|src|action|formaction)\s*=\s*["\']?\s*(?:javascript|vbscript|data:text/html)', re.IGNORECASE)
# `action="#..."` stays on the page; anything else posts somewhere, and that is
# the phishing shape the iframe sandbox does nothing about.
_FORM_ACTION_RE = re.compile(r'<\s*form\b[^>]*\saction\s*=\s*["\']([^"\']*)["\']', re.IGNORECASE)
# @import pulls in a stylesheet from another origin at render time — a tracking
# beacon and a way to change the block's look after it was reviewed.
_CSS_IMPORT_RE = re.compile(r'@import\b', re.IGNORECASE)
_CSS_URL_RE = re.compile(r'url\(\s*["\']?\s*(javascript|vbscript|data:text/html)', re.IGNORECASE)


def shared_component_problems(html, css, policy='static'):
    """Every reason this artefact may not be shared, in the caller's words.
    Empty list = acceptable. Mirrors auditSharedHtml in componentExport.js."""
    problems = []
    markup = html or ''
    styles = css or ''

    if not markup.strip():
        problems.append('There is nothing to share.')
    if len(markup) > MAX_SHARED_HTML:
        problems.append(f'The markup is larger than {MAX_SHARED_HTML // 1024} KB.')
    if len(styles) > MAX_SHARED_CSS:
        problems.append(f'The styles are larger than {MAX_SHARED_CSS // 1024} KB.')

    if policy != 'interactive':
        if _SCRIPT_TAG_RE.search(markup):
            problems.append('Scripts, frames and external references cannot be shared.')
        if _HANDLER_RE.search(markup):
            problems.append('Inline event handlers (onclick and friends) cannot be shared.')
    if _BAD_URL_RE.search(markup):
        problems.append('javascript: and data:text/html URLs cannot be shared.')
    for action in _FORM_ACTION_RE.findall(markup):
        if action.strip() and not action.strip().startswith('#'):
            problems.append('A form that posts to another address cannot be shared.')
            break
    if _CSS_IMPORT_RE.search(styles) or _CSS_URL_RE.search(styles):
        problems.append('Styles may not import or reference another site.')
    return problems


def shared_component_oversized(payload):
    """Whether the SUBMITTED artefact was too big — checked before the
    sanitizer truncates it, or the limit would silently trim instead of
    refusing and the author would never learn their block was cut in half."""
    data = payload if isinstance(payload, dict) else {}
    problems = []
    if len(_str(data.get('html'))) > MAX_SHARED_HTML:
        problems.append(f'The markup is larger than {MAX_SHARED_HTML // 1024} KB.')
    if len(_str(data.get('css'))) > MAX_SHARED_CSS:
        problems.append(f'The styles are larger than {MAX_SHARED_CSS // 1024} KB.')
    return problems


def sanitize_shared_component(payload):
    """Allowlist rebuild of a shared-component submission. Anything not named
    here is dropped — the same contract the component allowlist uses, and the
    same trap: a field added to the model without being added here is saved as
    nothing at all."""
    data = payload if isinstance(payload, dict) else {}
    tags = data.get('tags')
    clean_tags = []
    if isinstance(tags, list):
        for tag in tags[:8]:
            text = _str(tag)[:24].strip()
            if text:
                clean_tags.append(text)
    return {
        'title': _str(data.get('title'))[:80].strip(),
        'description': _str(data.get('description'))[:300].strip(),
        'tags': clean_tags,
        'html': _str(data.get('html'))[:MAX_SHARED_HTML],
        'css': _str(data.get('css'))[:MAX_SHARED_CSS],
        'fonts': [
            _str(f)[:60].strip()
            for f in (data.get('fonts') if isinstance(data.get('fonts'), list) else [])[:12]
            if _str(f).strip()
        ],
        'natural_width': int(_num(data.get('natural_width'), 0, 0, 4000)),
        'natural_height': int(_num(data.get('natural_height'), 0, 0, 4000)),
        # Anything but an explicit 'private' is public. Sharing is the point of
        # the endpoint, and a typo in this field must not quietly hide a block
        # its author meant to offer.
        'visibility': 'private' if _str(data.get('visibility')) == 'private' else 'public',
    }


# ---------------------------------------------------------------------------
# Published documents
# ---------------------------------------------------------------------------

# One page's rendered document. The writers produce far smaller pages than this
# even with inlined images; the cap is here so a single save cannot fill the
# table, not because a real page ever approaches it.
MAX_PUBLISHED_PAGES = 40
MAX_PUBLISHED_PAGE_BYTES = MAX_FILE_BYTES
MAX_PUBLISHED_TOTAL_BYTES = 250 * 1024 * 1024
_PUBLISHED_PATH_RE = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')


def _published_path(value, taken):
    """A URL segment for one page: lowercase slug, or '' for the home page."""
    path = _str(value).strip().strip('/').lower()[:140]
    path = re.sub(r'[^a-z0-9-]+', '-', path).strip('-')
    if path and not _PUBLISHED_PATH_RE.match(path):
        path = ''
    # Two pages cannot share an address; the later one gets a suffix rather
    # than overwriting a page the user can see in their own site.
    if path in taken:
        base, index = path or 'page', 2
        while f'{base}-{index}' in taken:
            index += 1
        path = f'{base}-{index}'
    return path


def clean_published_pages(value):
    """The rendered documents a publish is asking us to serve.

    The HTML is authored content and is stored as sent — it is served under a
    sandbox CSP and never with the app's origin privileges, the same contract
    the HTML-site iframe has always had. What is checked here is shape and
    size, so one save cannot bloat the database or claim another page's URL.
    """
    if value in (None, ''):
        return []
    if not isinstance(value, list):
        raise serializers.ValidationError('published_pages must be a list.')
    if len(value) > MAX_PUBLISHED_PAGES:
        raise serializers.ValidationError(
            f'Too many pages to publish (max {MAX_PUBLISHED_PAGES}).')

    cleaned, taken, total = [], set(), 0
    for position, page in enumerate(value):
        if not isinstance(page, dict):
            raise serializers.ValidationError('Each published page must be an object.')
        html = page.get('html')
        if not isinstance(html, str):
            html = ''
        size = text_bytes(html)
        if size > MAX_PUBLISHED_PAGE_BYTES:
            raise serializers.ValidationError('A published page is too large (max 100 MB).')
        total += size
        if total > MAX_PUBLISHED_TOTAL_BYTES:
            raise serializers.ValidationError('The published site is too large (max 250 MB).')
        path = _published_path(page.get('path'), taken)
        taken.add(path)
        cleaned.append({
            'path': path,
            'title': _str(page.get('title'))[:200],
            'html': html,
            'no_index': bool(page.get('noIndex') or page.get('no_index')),
            'position': position,
            'page_id': _str(page.get('pageId') or page.get('page_id'))[:200],
        })
    return cleaned
