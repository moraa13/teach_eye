"""Polite, on-disk-cached scraper for kompege.ru reference EGE tasks.

NOT shipped in the production image. Used by maintainers to seed the EGE
template corpus — see docs/EGE_CONSTRUCTOR_PLAN.md.

Public entry point: `python -m scripts.scrape_kompege --task 13 --limit 20`.
"""
