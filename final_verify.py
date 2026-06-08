import sys
sys.path.insert(0, r'C:\Users\Аслан\TeachEye')

from shared.socratic_bank import SOCRATIC, count_words, total_replies

# 1. Verify word counts
violations = []
for key, replies in SOCRATIC.items():
    for r in replies:
        wc = count_words(r)
        if not (7 <= wc <= 10):
            violations.append((key, r, wc))

print(f"=== Word Count Check ===")
print(f"Total replies: {total_replies()}")
print(f"Violations: {len(violations)}")
if violations:
    for key, r, wc in violations[:5]:
        print(f"  {key}: {wc} words | {r}")

# 2. Verify Greek inserts
greek_phrases = ["Клянусь Аполлоном", "Клянусь Зевсом", "Клянусь Афиной", "Клянусь Олимпом", "Клянусь всеми богами"]
greek_count = sum(
    1 for replies in SOCRATIC.values() for r in replies if any(g in r for g in greek_phrases)
)
print(f"\n=== Greek Inserts ===")
print(f"Total: {greek_count} ({greek_count/total_replies()*100:.1f}%)")
print(f"Target: ~15%")

# 3. Verify no zoomer slang
bad_words = ["кринж", "вайб", "имба", "чилл", "кек", "лол", "рофл", "топ"]
bad_found = []
for key, replies in SOCRATIC.items():
    for r in replies:
        for bad in bad_words:
            if bad in r.lower():
                bad_found.append((key, r, bad))

print(f"\n=== Zoomer Slang Check ===")
print(f"Violations: {len(bad_found)}")
if bad_found:
    for key, r, bad in bad_found[:5]:
        print(f"  {key}: found '{bad}' in '{r}'")

# 4. Verify no answer reveal (no specific numbers or formulas)
# This is a soft check — we look for patterns like "ответ = " or specific numbers
reveal_patterns = ["ответ =", "ответ:", "правильный ответ", "ответ —", "ответ это"]
reveal_found = []
for key, replies in SOCRATIC.items():
    for r in replies:
        for pattern in reveal_patterns:
            if pattern in r.lower():
                reveal_found.append((key, r, pattern))

print(f"\n=== Answer Reveal Check ===")
print(f"Suspicious patterns: {len(reveal_found)}")
if reveal_found:
    for key, r, pattern in reveal_found[:5]:
        print(f"  {key}: found '{pattern}' in '{r}'")

# 5. Verify structure
print(f"\n=== Structure Check ===")
print(f"Keys: {len(SOCRATIC)}")
print(f"Expected: 69 (16*4 + 5 streak)")

# Check per-task keys
for n in range(1, 17):
    for prefix in ["task.correct", "task.correct.struggle", "task.incorrect", "task.incorrect.repeat"]:
        key = f"{prefix}.{n}"
        if key not in SOCRATIC:
            print(f"  MISSING: {key}")
        elif len(SOCRATIC[key]) != 8:
            print(f"  WRONG COUNT: {key} has {len(SOCRATIC[key])} variants (expected 8)")

# Check streak keys
for key in ["streak_3", "streak_5", "streak_10", "streak_broken_3", "streak_broken_5"]:
    if key not in SOCRATIC:
        print(f"  MISSING: {key}")
    elif len(SOCRATIC[key]) != 8:
        print(f"  WRONG COUNT: {key} has {len(SOCRATIC[key])} variants (expected 8)")

print("\n=== All Checks Complete ===")
