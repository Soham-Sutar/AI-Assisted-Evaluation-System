from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import select

from app.core.database import get_db
from app.api.deps import require_roles
from app.models.user import User, UserRole
from app.models.examination import Examination
from app.models.question import Question
from app.schemas.question import QuestionCreate, QuestionUpdate, QuestionRead

router = APIRouter(tags=["Questions"])


def _sync_exam_total_marks(db: Session, exam_id: str) -> None:
    exam = db.get(Examination, exam_id)
    if exam:
        stmt = select(Question).where(Question.examination_id == exam_id)
        questions = db.scalars(stmt).all()
        q_sum = sum(q.max_marks for q in questions)
        exam.total_marks = round(q_sum, 2)
        db.commit()


@router.post("", response_model=QuestionRead, status_code=status.HTTP_201_CREATED)
@router.post("/", response_model=QuestionRead, status_code=status.HTTP_201_CREATED, include_in_schema=False)
def create_question(
    examination_id: str,
    payload: QuestionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
) -> QuestionRead:
    """Create a new question for an examination with optional model answer and rubric (Admin only)."""
    exam = db.get(Examination, examination_id)
    if not exam:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Examination with ID '{examination_id}' not found.",
        )

    # Check for duplicate question number
    stmt = select(Question).where(
        Question.examination_id == examination_id,
        Question.question_number == payload.question_number,
    )
    if db.scalars(stmt).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Question number {payload.question_number} already exists for this examination.",
        )

    question = Question(
        examination_id=examination_id,
        question_number=payload.question_number,
        question_text=payload.question_text.strip(),
        max_marks=payload.max_marks,
        model_answer_text=payload.model_answer_text.strip() if payload.model_answer_text else None,
        rubric_json=payload.rubric_json,
    )
    db.add(question)
    db.commit()
    db.refresh(question)
    _sync_exam_total_marks(db, examination_id)
    return question


@router.get("", response_model=List[QuestionRead])
@router.get("/", response_model=List[QuestionRead], include_in_schema=False)
def list_questions(
    examination_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.FACULTY)),
) -> List[QuestionRead]:
    """List all questions for an examination ordered by question number (Admin and Faculty)."""
    exam = db.get(Examination, examination_id)
    if not exam:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Examination with ID '{examination_id}' not found.",
        )

    stmt = (
        select(Question)
        .where(Question.examination_id == examination_id)
        .order_by(Question.question_number.asc())
    )
    return list(db.scalars(stmt).all())


@router.get("/{question_id}", response_model=QuestionRead)
def get_question(
    examination_id: str,
    question_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.FACULTY)),
) -> QuestionRead:
    """Get question details by ID (Admin and Faculty)."""
    stmt = select(Question).where(
        Question.id == question_id,
        Question.examination_id == examination_id,
    )
    question = db.scalars(stmt).first()
    if not question:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Question with ID '{question_id}' not found for examination '{examination_id}'.",
        )
    return question


@router.put("/{question_id}", response_model=QuestionRead)
def update_question(
    examination_id: str,
    question_id: str,
    payload: QuestionUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
) -> QuestionRead:
    """Update question content, marks, model answer, or rubric criteria (Admin only)."""
    stmt = select(Question).where(
        Question.id == question_id,
        Question.examination_id == examination_id,
    )
    question = db.scalars(stmt).first()
    if not question:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Question with ID '{question_id}' not found for examination '{examination_id}'.",
        )

    if payload.question_number is not None and payload.question_number != question.question_number:
        existing = db.scalars(
            select(Question).where(
                Question.examination_id == examination_id,
                Question.question_number == payload.question_number,
            )
        ).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Question number {payload.question_number} already exists for this examination.",
            )
        question.question_number = payload.question_number

    if payload.question_text is not None:
        question.question_text = payload.question_text.strip()
    if payload.max_marks is not None:
        question.max_marks = payload.max_marks
    if payload.model_answer_text is not None:
        question.model_answer_text = payload.model_answer_text.strip() if payload.model_answer_text else None
    if payload.rubric_json is not None:
        question.rubric_json = payload.rubric_json

    db.commit()
    db.refresh(question)
    _sync_exam_total_marks(db, examination_id)
    return question


@router.delete("/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question(
    examination_id: str,
    question_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
):
    """Delete a question from an examination (Admin only)."""
    stmt = select(Question).where(
        Question.id == question_id,
        Question.examination_id == examination_id,
    )
    question = db.scalars(stmt).first()
    if not question:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Question with ID '{question_id}' not found for examination '{examination_id}'.",
        )
    db.delete(question)
    db.commit()
    _sync_exam_total_marks(db, examination_id)
    return None


top_level_questions_router = APIRouter(prefix="/questions", tags=["Questions"])


@top_level_questions_router.get("/{question_id}", response_model=QuestionRead)
def get_question_direct(
    question_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.FACULTY)),
) -> QuestionRead:
    question = db.get(Question, question_id)
    if not question:
        raise HTTPException(status_code=404, detail=f"Question with ID '{question_id}' not found")
    return question


@top_level_questions_router.put("/{question_id}", response_model=QuestionRead)
def update_question_direct(
    question_id: str,
    payload: QuestionUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
) -> QuestionRead:
    question = db.get(Question, question_id)
    if not question:
        raise HTTPException(status_code=404, detail=f"Question with ID '{question_id}' not found")
    if payload.question_number is not None and payload.question_number != question.question_number:
        existing = db.scalars(
            select(Question).where(
                Question.examination_id == question.examination_id,
                Question.question_number == payload.question_number,
                Question.id != question_id,
            )
        ).first()
        if existing:
            raise HTTPException(status_code=409, detail=f"Question number {payload.question_number} already exists")
        question.question_number = payload.question_number

    if payload.question_text is not None:
        question.question_text = payload.question_text.strip()
    if payload.max_marks is not None:
        question.max_marks = payload.max_marks
    if payload.model_answer_text is not None:
        question.model_answer_text = payload.model_answer_text.strip() if payload.model_answer_text else None
    if payload.rubric_json is not None:
        question.rubric_json = payload.rubric_json

    db.commit()
    db.refresh(question)
    _sync_exam_total_marks(db, question.examination_id)
    return question


@top_level_questions_router.delete("/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question_direct(
    question_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
):
    question = db.get(Question, question_id)
    if not question:
        raise HTTPException(status_code=404, detail=f"Question with ID '{question_id}' not found")
    exam_id = question.examination_id
    db.delete(question)
    db.commit()
    _sync_exam_total_marks(db, exam_id)
    return None

