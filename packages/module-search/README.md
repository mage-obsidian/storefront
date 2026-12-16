> **Read-only mirror.** This package is developed in [mage-obsidian/storefront](https://github.com/mage-obsidian/storefront) and copied here automatically. Open issues and pull requests there.

# MageObsidian — Search

[![Latest Version](https://img.shields.io/packagist/v/mage-obsidian/module-search.svg?style=flat-square)](https://packagist.org/packages/mage-obsidian/module-search)
[![License](https://img.shields.io/packagist/l/mage-obsidian/module-search.svg?style=flat-square)](https://packagist.org/packages/mage-obsidian/module-search)

[![Star MageObsidian](https://img.shields.io/github/stars/mage-obsidian/module-modern-frontend?style=flat-square&label=Star%20the%20core%20repo&logo=github)](https://github.com/mage-obsidian/module-modern-frontend)

📚 [Documentation](https://mage-obsidian.jeanmarcos.dev/) · 🚀 [Live demo](https://mage-obsidian-demo.jeanmarcos.dev/) · 💬 [Discussions](https://github.com/mage-obsidian/module-modern-frontend/discussions)

Filtering, sorting and paging a category or search listing stop re-assembling the
whole page. The first view is still server-rendered HTML; every interaction after
it fetches only the regions that change.

## What it actually does

A listing URL with `?obsidian_fragment=1` runs the **native controller in full** —
category registered, layer resolved, custom design applied, layout built — and
then, instead of rendering the page, answers with the regions that change:

```json
{ "sections": { "filters": "<div …>", "listing": "<div …>" } }
```

The HTML is produced by the page's own blocks, classes and templates, so it
cannot drift from the markup it replaces. Prices in particular come out of the
renderer pool the page uses rather than being re-derived from raw numbers.

Nothing here is required for the listing to work. Every filter, sort and pager
control is a real link or a `<select>` whose options are real URLs; without JS,
with the feature off, or after a failed exchange the same click navigates.

## Measured

Magento 2.4.8, production mode with an optimised classmap and opcache, Luma
sample data, p50 of 15 uncached requests measured at nginx:

| | page | fragment | |
|---|---:|---:|---|
| Category listing | 94,4 ms · 152 KB | **75,7 ms · 117 KB** | −20 % |
| Category, one filter applied | 129,7 ms · 105 KB | **115,5 ms · 66 KB** | −11 % |
| Category, page 2 | 91,6 ms · 152 KB | **75,0 ms · 117 KB** | −18 % |
| Search results | 92,9 ms | **76,8 ms** | −17 % |

The saving is page assembly, not data: the layout is still generated in full so
that the fragment is the page's own markup — only the head, the chrome and the
page template are skipped.

## Install

```bash
composer require mage-obsidian/module-search
bin/magento module:enable MageObsidian_Search
bin/magento setup:upgrade
```

On by default. **Stores → Configuration → MageObsidian → Frontend → Product
Listing** turns it off; `?obsidian_data=0` turns it off for one visit.

## Theme contract

The module swaps regions the theme marks. `mage-obsidian/theme-default` already
carries them; a custom theme needs one attribute per region:

| Section | Where the attribute goes | Page |
|---|---|---|
| `filters` | root of `Magento_LayeredNavigation::layer/view.twig`, **outside** its visibility check | both |
| `listing` | root of `Magento_Catalog::product/list.twig` | category |
| `results` | root of `Magento_CatalogSearch::result.twig` | search |

```twig
<div data-obsidian-section="listing"> … </div>
```

The attribute must wrap the block's whole output, including its empty state — a
filter combination with no results still has to leave something to swap back.

Search marks `result.twig` rather than the grid inside it on purpose: that
template asks for the result count before rendering the grid, and that call is
what settles the toolbar's sort state. A fragment built from the grid alone
reproduces the markup of a page that was never rendered that way.

## Animation

A swap is applied directly, never inside `document.startViewTransition`: that API
puts a `::view-transition` layer over the whole page for the length of the
animation and drops the clicks that land on it, which loses filter clicks made in
quick succession. Cards move with FLIP on the Web Animations API instead. Before
the swap each `.product-item` is measured and keyed by its `product-item--<id>`
class (falling back to `data-product-id`, then the link `href`). The swap is
applied synchronously, so the DOM is clickable at once. Then every surviving card
that changed position slides from where it was to where it is (280 ms,
`cubic-bezier(0.2, 0, 0, 1)`), and every card that was not there before fades and
scales in (220 ms). A card that did not move is left alone. A swap that arrives
mid-animation measures the card where it is on screen and cancels the running
animation, so quick consecutive clicks re-target smoothly. Nothing blocks the DOM
or the pointer; the motion is skipped under `prefers-reduced-motion`, while a
modal dialog is open and in browsers without `Element.animate`.

Navigating to a product from a listing is a separate matter: that is a full page
navigation and keeps its cross-document view transition.

Scrolling, when a swap needs it, happens before the DOM is replaced, so the
visitor lands on the first changed section.

## Extending

`SectionPool` is the whole contract. A module that adds a region to a listing
declares it:

```xml
<type name="MageObsidian\Search\Model\Fragment\SectionPool">
    <arguments>
        <argument name="sections" xsi:type="array">
            <item name="catalog_category_view" xsi:type="array">
                <item name="promo" xsi:type="string">my.promo.block</item>
            </item>
        </argument>
    </arguments>
</type>
```

**Declaration order is render order, and it has to match the page.** The sidebar
sits before the content in every two-column layout, and rendering the layered
navigation is what settles the layer before the grid asks it anything; listing
first and the toolbar comes back with a different sort and page size than the
page had. Set a block name to an empty string to switch a section off.

`mageobsidian_listing_fragment` is a layout handle added before the layout is
built; it removes the page furniture. Override it if a servable region of yours
lives in a container it drops.

The exchange announces itself on the event bus as `listing_navigate_before`,
`_after` and `_failed` (mirrored on `window` as `obsidian:listing_navigate_*`).
`_after` is what re-binds enhancers whose elements were just replaced.

## Failure behaviour

- A section whose block the layout did not produce → the whole request fails:
  HTTP 500, `{"error":true}`, `no-store`, `critical` in the log. Never half a
  listing.
- The client swaps all sections or none, then falls back to a full navigation.
  Two dead exchanges in a row and it unbinds itself for the rest of the visit.
- A forward, a redirect or a 404 answers as a page; the client sees no JSON and
  navigates.

## Caching

The fragment is exactly as cacheable as the page it comes from: the same layout
decides it, and `X-Magento-Tags` is stamped from the same blocks, so a product or
category save invalidates both. Fragments are separate cache objects from the
pages, and the client sorts the query string so one set of filters is one object
however the visitor clicked into it.

Cardinality is the limit, not configuration: a single category with 13 filter
groups has more combinations than any cache can hold. What caches is the head of
the distribution — one or two filters — which is what the traffic actually is.

## Known limits

- A **static-only category** (display mode PAGE) renders no listing region, so
  the fragment would produce one the page does not have. Unreachable in practice:
  such a page has no filter, sort or pager control to intercept, and the
  all-or-nothing swap falls back if one is ever requested.
- Search results with any parameter beyond the query are marked `no-cache` by
  Magento itself (`CatalogSearch\Controller\Result\Index::getNotCacheableResult`).
  That applies to the page too; fragments inherit it.

## Documentation

For more details, visit the [official documentation](https://mage-obsidian.jeanmarcos.dev/).
