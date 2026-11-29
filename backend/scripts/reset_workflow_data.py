"""
Development-only script to safely reset workflow data while preserving
academic setup, users, credentials, roles, and schema configuration.

Usage:
    Dry-run preview (safe, no changes made):
        docker compose exec backend python scripts/reset_workflow_data.py --dry-run
    
    Execute deletion (only after explicit approval):
        docker compose exec backend python scripts/reset_workflow_data.py --execute
"""

import sys
import shutil
import argparse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy.orm import Session
from sqlalchemy import select

from app.core.database import SessionLocal
from app.models.answer_sheet import AnswerSheet
from app.models.answer_page import AnswerPage
from app.models.answer import Answer
from app.models.assignment import Assignment
from app.models.evaluation import Evaluation
from app.models.ai_evaluation import AIEvaluation
from app.models.review_case import ReviewCase
from app.models.final_score import FinalScore
from app.models.examination import Examination, ExamStatus
from app.models.question import Question
from app.models.student import Student
from app.models.subject import Subject
from app.models.faculty_subject import FacultySubject
from app.models.user import User
from app.core.config import settings


def inspect_counts(db: Session):
    workflow_counts = {
        "FinalScore": db.query(FinalScore).count(),
        "ReviewCase": db.query(ReviewCase).count(),
        "AIEvaluation": db.query(AIEvaluation).count(),
        "Evaluation": db.query(Evaluation).count(),
        "Assignment": db.query(Assignment).count(),
        "Answer": db.query(Answer).count(),
        "AnswerPage": db.query(AnswerPage).count(),
        "AnswerSheet": db.query(AnswerSheet).count(),
    }
    preserved_counts = {
        "User": db.query(User).count(),
        "Subject": db.query(Subject).count(),
        "Examination": db.query(Examination).count(),
        "Question": db.query(Question).count(),
        "Student": db.query(Student).count(),
        "FacultySubject": db.query(FacultySubject).count(),
    }
    storage_dir = Path(settings.STORAGE_PATH) / "answer_sheets"
    storage_count = 0
    storage_dirs = []
    if storage_dir.exists():
        storage_dirs = [p for p in storage_dir.iterdir() if p.is_dir()]
        storage_count = len(storage_dirs)

    return workflow_counts, preserved_counts, storage_dir, storage_count, storage_dirs


def run_reset(execute: bool = False):
    db = SessionLocal()
    try:
        wf_counts, pres_counts, storage_dir, storage_count, storage_dirs = inspect_counts(db)

        print("\n============================================================")
        print("          EVALAI WORKFLOW DATA RESET PREVIEW")
        print("============================================================")
        print("\n[WORKFLOW DATA TO BE PURGED]:")
        for model_name, count in wf_counts.items():
            print(f"  - {model_name:<16}: {count} records")

        print(f"\n[STORAGE DIRECTORIES TO BE PURGED]:")
        print(f"  - Path: {storage_dir}")
        print(f"  - Directories: {storage_count} answer-sheet directories")

        print("\n[PRESERVED ACADEMIC SETUP & USERS]:")
        for model_name, count in pres_counts.items():
            print(f"  - {model_name:<16}: {count} records (PRESERVED)")

        exams = db.query(Examination).all()
        exam_status_changes = [f"'{e.name}' ({e.status.value} -> READY)" for e in exams if e.status != ExamStatus.READY]
        if exam_status_changes:
            print(f"\n[EXAMINATION STATUS RESET TO READY]:")
            for esc in exam_status_changes:
                print(f"  - {esc}")

        if not execute:
            print("\n------------------------------------------------------------")
            print(">>> DRY-RUN ONLY: No records or files have been deleted.")
            print(">>> Awaiting explicit user confirmation before execution.")
            print("------------------------------------------------------------\n")
            return False

        print("\n------------------------------------------------------------")
        print(">>> EXECUTING RESET WORKFLOW DATA...")
        print("------------------------------------------------------------")

        # 1. Foreign-key ordered database deletion
        # Order: FinalScore -> ReviewCase -> AIEvaluation -> Evaluation -> Assignment -> Answer -> AnswerPage -> AnswerSheet
        db.query(FinalScore).delete(synchronize_session=False)
        db.query(ReviewCase).delete(synchronize_session=False)
        db.query(AIEvaluation).delete(synchronize_session=False)
        db.query(Evaluation).delete(synchronize_session=False)
        db.query(Assignment).delete(synchronize_session=False)
        db.query(Answer).delete(synchronize_session=False)
        db.query(AnswerPage).delete(synchronize_session=False)
        db.query(AnswerSheet).delete(synchronize_session=False)

        # Reset examination statuses
        for e in db.query(Examination).all():
            e.status = ExamStatus.READY

        db.commit()
        print("✓ Database workflow tables successfully purged in foreign-key order.")
        print("✓ All examination statuses reset to READY.")

        # 2. File system purge: remove only individual answer sheet directories
        removed_dir_count = 0
        if storage_dir.exists():
            for d in storage_dir.iterdir():
                if d.is_dir():
                    shutil.rmtree(d, ignore_errors=True)
                    removed_dir_count += 1
        print(f"✓ Purged {removed_dir_count} storage directories under {storage_dir}.")

        # Verify final state
        new_wf, new_pres, _, new_sc, _ = inspect_counts(db)
        print("\n[VERIFICATION AFTER RESET]:")
        print(f"  - Total workflow records remaining: {sum(new_wf.values())}")
        print(f"  - Preserved users: {new_pres['User']}")
        print(f"  - Preserved subjects: {new_pres['Subject']}")
        print(f"  - Preserved examinations: {new_pres['Examination']}")
        print(f"  - Preserved questions: {new_pres['Question']}")
        print(f"  - Preserved students: {new_pres['Student']}")
        print(f"  - Storage directories remaining: {new_sc}")
        print("\n>>> Reset completed successfully.")
        return True

    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="EvalAI Workflow Data Reset Tool")
    parser.add_argument("--execute", action="store_true", help="Execute the deletion (destructive)")
    parser.add_argument("--dry-run", action="store_true", help="Preview deletion counts without making changes")
    args = parser.parse_args()

    if args.execute:
        run_reset(execute=True)
    else:
        run_reset(execute=False)
