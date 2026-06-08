import sys
sys.path.insert(0, r'C:\Users\Аслан\TeachEye')
from shared.socratic_bank import verify_word_counts, verify_greek_inserts, total_replies

violations = verify_word_counts()
print('=== Word Count Violations ===')
if violations:
    for key, bad in violations.items():
        print(f'{key}: {len(bad)} violations')
        for r in bad[:2]:
            print(f'  "{r}" ({len(r.split())} words)')
else:
    print('All replies are 7-10 words.')

print(f'\n=== Total Replies: {total_replies()} ===')

greek = verify_greek_inserts()
total_greek = sum(greek.values())
print(f'\n=== Greek Inserts: {total_greek} ({total_greek/total_replies()*100:.1f}%) ===')
print('Per key:')
for key, count in greek.items():
    if count > 0:
        print(f'  {key}: {count}/8')
