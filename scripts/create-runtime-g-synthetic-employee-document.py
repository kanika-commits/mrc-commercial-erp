from pathlib import Path

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer


output = Path("output/pdf/runtime-g-synthetic-employee-document.pdf")
output.parent.mkdir(parents=True, exist_ok=True)

styles = getSampleStyleSheet()
doc = SimpleDocTemplate(
    str(output),
    pagesize=A4,
    rightMargin=22 * mm,
    leftMargin=22 * mm,
    topMargin=22 * mm,
    bottomMargin=22 * mm,
)

story = [
    Paragraph("SITEQUBE CLONE TEST DOCUMENT", styles["Title"]),
    Spacer(1, 12),
    Paragraph("Runtime G synthetic employee-document import fixture", styles["Heading2"]),
    Spacer(1, 12),
    Paragraph("This document contains synthetic test content only. It is not an identity document and contains no real personal, payroll, or government data.", styles["BodyText"]),
    Spacer(1, 8),
    Paragraph("Organization: Runtime G clone", styles["BodyText"]),
    Paragraph("Purpose: Employee Document Import validation", styles["BodyText"]),
    Paragraph("Test marker: RUNTIME-G-SYNTHETIC-DOCUMENT-001", styles["BodyText"]),
]

doc.build(story)
print(output)
