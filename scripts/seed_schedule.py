"""Seed script to populate lesson_schedule from the teacher's actual schedule.

Usage: py seed_schedule.py
"""
import sys
import os

# Add project root to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from server.models import SessionLocal, Teacher, Lesson, LessonSchedule, Base, engine
from datetime import datetime

# Schedule data from the image
# Format: (weekday, lesson_number, class_name, room)
# weekday: 0=Monday, 1=Tuesday, 2=Wednesday, 3=Thursday, 4=Friday, 5=Saturday
SCHEDULE_DATA = [
    # Monday (Пн)
    (0, 2, "8А", "4.21"),
    (0, 3, "8Б", "4.21"),
    (0, 4, "9Б", "4.21"),
    (0, 5, "8В", "4.21"),
    (0, 7, "9А", "4.21"),
    (0, 8, "9Ю", "4.21"),

    # Tuesday (Вт)
    (1, 1, "8Д", "4.21"),
    (1, 3, "8Ю", "4.21"),
    (1, 4, "9Б", "4.21"),
    (1, 5, "6Е", "4.21"),
    (1, 6, "6Е", "4.21"),
    (1, 7, "9В", "4.21"),
    (1, 8, "8А", "4.21"),  # 8А-З/8Б-З/8В-З/8Д-З (group)

    # Wednesday (Ср)
    (2, 1, "9В", "4.21"),
    (2, 3, "9Д", "4.21"),
    (2, 4, "11Ч", "4.21"),
    (2, 5, "8Ш", "4.21"),
    (2, 6, "6З", "4.21"),
    (2, 7, "9Ч", "4.21"),
    (2, 8, "8Я", "4.21"),
    (2, 9, "9А", "4.21"),  # 9А-З/9Б-З/9В-З/9Д-З/9Ш/9Ю/9Я (group)

    # Thursday (Чт)
    (3, 1, "8В", "4.21"),
    (3, 2, "8Д", "4.21"),
    (3, 3, "8А", "4.21"),
    (3, 4, "8Б", "4.21"),
    (3, 6, "6И", "4.21"),
    (3, 7, "6З", "4.21"),

    # Friday (Пт)
    (4, 1, "9Д", "4.21"),
    (4, 2, "9Ш", "4.21"),
    (4, 3, "9Ш", "4.21"),
    (4, 4, "8Ч", "4.21"),
    (4, 5, "9А", "4.21"),
    (4, 6, "6Л", "4.21"),
    (4, 7, "6Д", "4.21"),
    (4, 8, "9Я", "4.21"),
]

def seed_schedule():
    """Creates lessons for each class and populates the schedule."""
    db = SessionLocal()

    try:
        # Find or create teacher
        teacher = db.query(Teacher).filter(Teacher.name == "Гусейнов Аслан Махирович").first()
        if not teacher:
            # Try to find any teacher
            teacher = db.query(Teacher).first()
            if not teacher:
                print("No teacher found. Please create a teacher first.")
                return
            print(f"Using teacher: {teacher.name}")
        else:
            print(f"Found teacher: {teacher.name}")

        # Get unique classes
        classes = sorted(set(item[2] for item in SCHEDULE_DATA))
        print(f"Classes: {', '.join(classes)}")

        # Create lessons for each class if they don't exist
        class_lessons = {}
        for class_name in classes:
            lesson = db.query(Lesson).filter(
                Lesson.teacher_id == teacher.id,
                Lesson.title.like(f"%{class_name}%")
            ).first()

            if not lesson:
                lesson = Lesson(
                    title=f"Информатика {class_name}",
                    teacher_id=teacher.id,
                    grade_band=class_name[:1] if class_name[:1].isdigit() else None,
                    topic="Информатика",
                    status="draft",
                    is_template=True,
                    created_at=datetime.utcnow(),
                )
                db.add(lesson)
                db.flush()
                print(f"Created lesson: {lesson.title} (id={lesson.id})")
            else:
                print(f"Found lesson: {lesson.title} (id={lesson.id})")

            class_lessons[class_name] = lesson

        # Clear existing schedule for this teacher
        db.query(LessonSchedule).filter(
            LessonSchedule.teacher_id == teacher.id
        ).delete()
        db.flush()

        # Add schedule entries
        for weekday, lesson_number, class_name, room in SCHEDULE_DATA:
            lesson = class_lessons.get(class_name)
            if not lesson:
                print(f"Warning: No lesson for class {class_name}")
                continue

            entry = LessonSchedule(
                teacher_id=teacher.id,
                lesson_id=lesson.id,
                class_name=class_name,
                weekday=weekday,
                lesson_number=lesson_number,
                room=room,
                active=True,
                created_at=datetime.utcnow(),
            )
            db.add(entry)

        db.commit()
        print(f"\nSuccessfully seeded {len(SCHEDULE_DATA)} schedule entries for {len(classes)} classes")

    except Exception as e:
        db.rollback()
        print(f"Error: {e}")
        raise
    finally:
        db.close()

if __name__ == "__main__":
    seed_schedule()
