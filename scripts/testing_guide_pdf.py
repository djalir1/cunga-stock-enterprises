"""Builds docs/Cunga-Stock-Testing-Guide.pdf from docs/TESTING_GUIDE.md (headings, lists, tables, code, **bold**, *italic*, `code`).
Run: python scripts/testing_guide_pdf.py"""
import re
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Image, KeepTogether, Paragraph, Preformatted, SimpleDocTemplate, Spacer, Table, TableStyle

FONT_DIR = 'node_modules/dejavu-fonts-ttf/ttf/'
pdfmetrics.registerFont(TTFont('Sans', FONT_DIR + 'DejaVuSans.ttf'))
pdfmetrics.registerFont(TTFont('Sans-Bold', FONT_DIR + 'DejaVuSans-Bold.ttf'))
pdfmetrics.registerFont(TTFont('Sans-Italic', FONT_DIR + 'DejaVuSans-Oblique.ttf'))
pdfmetrics.registerFont(TTFont('Sans-BoldItalic', FONT_DIR + 'DejaVuSans-BoldOblique.ttf'))
pdfmetrics.registerFont(TTFont('Mono', FONT_DIR + 'DejaVuSansMono.ttf'))
pdfmetrics.registerFontFamily('Sans', normal='Sans', bold='Sans-Bold', italic='Sans-Italic', boldItalic='Sans-BoldItalic')

NAVY = colors.HexColor('#0B2A5B')
MUTED = colors.HexColor('#64748B')
LINE = colors.HexColor('#E2E8F0')
body = ParagraphStyle('b', fontName='Sans', fontSize=9.5, leading=13.5, spaceAfter=4)
cell = ParagraphStyle('c', parent=body, fontSize=8.2, leading=10.5, spaceAfter=0)
head = ParagraphStyle('hc', parent=cell, fontName='Sans-Bold', textColor=colors.white)
h1 = ParagraphStyle('h1', fontName='Sans-Bold', fontSize=20, leading=24, textColor=NAVY, spaceAfter=6)
h2 = ParagraphStyle('h2', fontName='Sans-Bold', fontSize=14, leading=18, textColor=NAVY, spaceBefore=10, spaceAfter=6, keepWithNext=True)
h3 = ParagraphStyle('h3', fontName='Sans-Bold', fontSize=11, leading=14, textColor=NAVY, spaceBefore=6, spaceAfter=4, keepWithNext=True)
li = ParagraphStyle('li', parent=body, leftIndent=14, bulletIndent=3)
code = ParagraphStyle('code', fontName='Mono', fontSize=9, leading=12, backColor=colors.HexColor('#F1F5F9'), borderPadding=6, spaceBefore=4, spaceAfter=8)


def inline(t):
    t = t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    t = re.sub(r'`([^`]+)`', r'<font name="Mono">\1</font>', t)
    t = re.sub(r'\*\*([^*]+)\*\*', r'<b>\1</b>', t)
    t = re.sub(r'(?<![*\w])\*([^*]+)\*(?!\w)', r'<i>\1</i>', t)
    return t


def table(rows):
    data = [[Paragraph(inline(c), head if i == 0 else cell) for c in r] for i, r in enumerate(rows)]
    t = Table(data, repeatRows=1, hAlign='LEFT', colWidths=[(A4[0] - 36 * mm) / len(rows[0])] * len(rows[0]))
    t.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, 0), NAVY), ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                           ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#F8FAFC')]),
                           ('GRID', (0, 0), (-1, -1), 0.4, LINE), ('TOPPADDING', (0, 0), (-1, -1), 3), ('BOTTOMPADDING', (0, 0), (-1, -1), 3)]))
    return t


def build(src='docs/TESTING_GUIDE.md', out='docs/Cunga-Stock-Testing-Guide.pdf'):
    lines = open(src, encoding='utf-8').read().split('\n')
    story = [Image('public/brand/cunga-stock-enterprise-logo.png', width=55 * mm, height=55 * mm * 607 / 926, hAlign='LEFT'), Spacer(1, 6)]
    i = 0
    while i < len(lines):
        l = lines[i]
        if l.startswith('```'):
            j = i + 1
            while not lines[j].startswith('```'): j += 1
            story.append(Preformatted('\n'.join(lines[i + 1:j]), code)); i = j + 1; continue
        if l.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].startswith('|'):
                if not re.match(r'^\|[-| ]+\|$', lines[i]): rows.append([c.strip() for c in lines[i].strip('|').split('|')])
                i += 1
            story.append(Spacer(1, 2)); story.append(table(rows)); story.append(Spacer(1, 6)); continue
        if l.startswith('# '): story.append(Paragraph(inline(l[2:]), h1))
        elif l.startswith('## '): story.append(Paragraph(inline(l[3:]), h2))
        elif l.startswith('### '): story.append(Paragraph(inline(l[4:]), h3))
        elif l.strip() == '---': story.append(Spacer(1, 4))
        elif re.match(r'^\s*[-*] ', l) or re.match(r'^\s*\d+\. ', l):
            m = re.match(r'^\s*(?:([-*])|(\d+)\.) (.*)$', l)
            text = m.group(3)
            while i + 1 < len(lines) and lines[i + 1].startswith('   ') and lines[i + 1].strip():  # wrapped list text
                i += 1; text += ' ' + lines[i].strip()
            story.append(Paragraph(inline(text), li, bulletText='•' if m.group(1) else f'{m.group(2)}.'))
        elif l.strip():
            text = l.strip()
            while i + 1 < len(lines) and lines[i + 1].strip() and not re.match(r'^(#|\||```|---|\s*[-*] |\s*\d+\. )', lines[i + 1]):
                i += 1; text += ' ' + lines[i].strip()
            story.append(Paragraph(inline(text), body))
        i += 1

    def footer(c, d):
        c.setFont('Sans', 7.5); c.setFillColor(MUTED)
        c.drawString(18 * mm, 10 * mm, 'Cunga Stock Enterprise · Testing guide')
        c.drawRightString(A4[0] - 18 * mm, 10 * mm, str(d.page))
    SimpleDocTemplate(out, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=18 * mm,
                      title='Cunga Stock Enterprise: testing guide').build(story, onFirstPage=footer, onLaterPages=footer)
    print('wrote', out)


if __name__ == '__main__':
    build()
