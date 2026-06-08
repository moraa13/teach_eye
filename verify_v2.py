import sys
sys.path.insert(0, r'C:\Users\Аслан\TeachEye')
from shared.socratic_bank import SOCRATIC, count_words

# Check Greek inserts
greek_phrases = ["Клянусь Аполлоном", "Клянусь Зевсом", "Клянусь Афиной", "Клянусь Олимпом", "Клянусь всеми богами"]
total_replies = sum(len(v) for v in SOCRATIC.values())
greek_count = 0

for key, replies in SOCRATIC.items():
    count = sum(1 for r in replies if any(g in r for g in greek_phrases))
    greek_count += count

print(f"Total replies: {total_replies}")
print(f"Greek inserts: {greek_count} ({greek_count/total_replies*100:.1f}%)")
print(f"Target: ~15% (~{int(total_replies*0.15)} replies)")

# Check a few samples
print("\n=== Sample Replies ===")
for key in ["task.correct.1", "task.incorrect.3", "streak_broken_5"]:
    print(f"\n{key}:")
    for r in SOCRATIC[key][:3]:
        print(f"  ({count_words(r)} words) {r}")
