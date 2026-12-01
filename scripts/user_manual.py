"""Builds the official user manual: docs/Cunga-Stock-Enterprise-User-Manual.pdf
Run: python scripts/user_manual.py
"""
from datetime import date
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.graphics.shapes import Drawing, Rect, String, Line, Polygon
from reportlab.platypus import (BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak,
                                Image, KeepTogether, NextPageTemplate, CondPageBreak)
from reportlab.platypus.tableofcontents import TableOfContents

FONT_DIR = 'node_modules/dejavu-fonts-ttf/ttf/'
pdfmetrics.registerFont(TTFont('Sans', FONT_DIR + 'DejaVuSans.ttf'))
pdfmetrics.registerFont(TTFont('Sans-Bold', FONT_DIR + 'DejaVuSans-Bold.ttf'))
pdfmetrics.registerFont(TTFont('Sans-Italic', FONT_DIR + 'DejaVuSans-Oblique.ttf'))
pdfmetrics.registerFont(TTFont('Sans-BoldItalic', FONT_DIR + 'DejaVuSans-BoldOblique.ttf'))
pdfmetrics.registerFontFamily('Sans', normal='Sans', bold='Sans-Bold', italic='Sans-Italic', boldItalic='Sans-BoldItalic')

NAVY = colors.HexColor('#0B2A5B')
GREEN = colors.HexColor('#2E9E44')
BLUE = colors.HexColor('#0EA5E9')
AMBER = colors.HexColor('#B45309')
RED = colors.HexColor('#B91C1C')
GREY = colors.HexColor('#64748B')
LIGHT = colors.HexColor('#F1F5F9')
LINE = colors.HexColor('#CBD5E1')

S = {
    'body': ParagraphStyle('body', fontName='Sans', fontSize=9.5, leading=14, textColor=colors.HexColor('#1E293B'), spaceAfter=5),
    'small': ParagraphStyle('small', fontName='Sans', fontSize=8, leading=11, textColor=GREY),
    'h1': ParagraphStyle('h1', fontName='Sans-Bold', fontSize=20, leading=25, textColor=NAVY, spaceBefore=4, spaceAfter=10),
    'h2': ParagraphStyle('h2', fontName='Sans-Bold', fontSize=13, leading=17, textColor=NAVY, spaceBefore=12, spaceAfter=6, keepWithNext=1),
    'h3': ParagraphStyle('h3', fontName='Sans-Bold', fontSize=10.5, leading=14, textColor=colors.HexColor('#0F172A'), spaceBefore=8, spaceAfter=3, keepWithNext=1),
    'bullet': ParagraphStyle('bullet', fontName='Sans', fontSize=9.5, leading=13.5, leftIndent=14, bulletIndent=4, spaceAfter=2.5),
    'step': ParagraphStyle('step', fontName='Sans', fontSize=9.5, leading=13.5, leftIndent=18, bulletIndent=2, spaceAfter=3),
    'cell': ParagraphStyle('cell', fontName='Sans', fontSize=8.5, leading=11.5),
    'cellb': ParagraphStyle('cellb', fontName='Sans-Bold', fontSize=8.5, leading=11.5, textColor=colors.white),
    'note': ParagraphStyle('note', fontName='Sans', fontSize=9, leading=13, textColor=colors.HexColor('#0F172A')),
    'toc1': ParagraphStyle('toc1', fontName='Sans-Bold', fontSize=10.5, leading=17, leftIndent=0),
    'toc2': ParagraphStyle('toc2', fontName='Sans', fontSize=9, leading=13, leftIndent=16, textColor=GREY),
}


class Doc(BaseDocTemplate):
    """Adds H1 / H2 headings to the table of contents and PDF bookmarks"""
    def afterFlowable(self, f):
        if isinstance(f, Paragraph) and f.style.name in ('h1', 'h2'):
            level = 0 if f.style.name == 'h1' else 1
            text = f.getPlainText()
            key = f'h{self.seq.nextf("heading")}'
            self.canv.bookmarkPage(key)
            self.canv.addOutlineEntry(text, key, level=level, closed=level > 0)
            self.notify('TOCEntry', (level, text, self.page, key))


def P(t, s='body'): return Paragraph(t, S[s] if isinstance(s, str) else s)
def H1(t): return [CondPageBreak(60 * mm), P(t, 'h1')]
def H2(t): return P(t, 'h2')
def H3(t): return P(t, 'h3')
def bullets(items): return [Paragraph(i, S['bullet'], bulletText='•') for i in items]
def steps(items): return [Paragraph(i, S['step'], bulletText=f'{n}.') for n, i in enumerate(items, 1)]


def box(text, tone='info'):
    """Coloured call-out (tip / important / approval)"""
    fill, edge = {'info': (colors.HexColor('#E0F2FE'), BLUE), 'warn': (colors.HexColor('#FEF3C7'), colors.HexColor('#D97706')),
                  'ok': (colors.HexColor('#DCFCE7'), GREEN), 'navy': (colors.HexColor('#E2E8F0'), NAVY)}[tone]
    t = Table([[Paragraph(text, S['note'])]], colWidths=[170 * mm])
    t.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, -1), fill), ('LINEBEFORE', (0, 0), (0, -1), 3, edge),
                           ('LEFTPADDING', (0, 0), (-1, -1), 9), ('RIGHTPADDING', (0, 0), (-1, -1), 9),
                           ('TOPPADDING', (0, 0), (-1, -1), 6), ('BOTTOMPADDING', (0, 0), (-1, -1), 6)]))
    return KeepTogether([Spacer(1, 3), t, Spacer(1, 6)])


def table(rows, widths, header=True):
    data = [[Paragraph(str(c), S['cellb'] if (header and i == 0) else S['cell']) for c in r] for i, r in enumerate(rows)]
    t = Table(data, colWidths=[w * mm for w in widths], repeatRows=1 if header else 0)
    st = [('GRID', (0, 0), (-1, -1), 0.4, LINE), ('VALIGN', (0, 0), (-1, -1), 'TOP'),
          ('LEFTPADDING', (0, 0), (-1, -1), 5), ('RIGHTPADDING', (0, 0), (-1, -1), 5), ('TOPPADDING', (0, 0), (-1, -1), 3.5), ('BOTTOMPADDING', (0, 0), (-1, -1), 3.5)]
    if header: st += [('BACKGROUND', (0, 0), (-1, 0), NAVY)]
    for i in range(1 if header else 0, len(rows)):
        if i % 2 == 0: st.append(('BACKGROUND', (0, i), (-1, i), LIGHT))
    t.setStyle(TableStyle(st))
    return KeepTogether([t, Spacer(1, 8)]) if len(rows) < 16 else t


def flow(labels, width=170, colors_=None, note=None):
    """Boxes joined by arrows, left to right (wraps nothing: keep 3–6 short labels)"""
    n = len(labels)
    W = width * mm; gap = 7 * mm; bw = (W - gap * (n - 1)) / n; bh = 15 * mm; H = bh + (6 * mm if note else 2 * mm)
    d = Drawing(W, H)
    for i, lab in enumerate(labels):
        x = i * (bw + gap); y = H - bh
        c = (colors_ or [NAVY] * n)[i]
        d.add(Rect(x, y, bw, bh, rx=4, ry=4, fillColor=c, strokeColor=None))
        lines = lab.split('\n')
        for j, ln in enumerate(lines):
            d.add(String(x + bw / 2, y + bh / 2 + (len(lines) - 1) * 5 - j * 10 - 3, ln, fontName='Sans-Bold', fontSize=7.6, fillColor=colors.white, textAnchor='middle'))
        if i < n - 1:
            ax = x + bw + 1.2 * mm; ay = y + bh / 2
            d.add(Line(ax, ay, ax + gap - 3.2 * mm, ay, strokeColor=GREY, strokeWidth=1.3))
            d.add(Polygon([ax + gap - 2.4 * mm, ay, ax + gap - 4.2 * mm, ay + 1.6 * mm, ax + gap - 4.2 * mm, ay - 1.6 * mm], fillColor=GREY, strokeColor=None))
    if note: d.add(String(0, 1 * mm, note, fontName='Sans-Italic', fontSize=7.5, fillColor=GREY))
    return KeepTogether([Spacer(1, 4), d, Spacer(1, 8)])


def org_chart():
    W, H = 170 * mm, 52 * mm
    d = Drawing(W, H)
    ow, oh = 70 * mm, 14 * mm
    d.add(Rect((W - ow) / 2, H - oh, ow, oh, rx=5, ry=5, fillColor=NAVY, strokeColor=None))
    d.add(String(W / 2, H - oh / 2 + 1, 'CENTRAL ADMIN — OWNER (CEO)', fontName='Sans-Bold', fontSize=8.5, fillColor=colors.white, textAnchor='middle'))
    d.add(String(W / 2, H - oh / 2 - 8, 'sees everything · approves · alerts · reports', fontName='Sans', fontSize=6.8, fillColor=colors.white, textAnchor='middle'))
    divs = ['Construction &\nReal Estate', 'Hardware\nSupply', 'Commodity\nTrading', 'Industrial Products\n(cooking oil)']
    bw = 38 * mm; gap = (W - 4 * bw) / 3; y = 2 * mm; bh = 17 * mm
    d.add(Line(W / 2, H - oh, W / 2, y + bh + 8 * mm, strokeColor=GREY, strokeWidth=1.2))
    d.add(Line(bw / 2, y + bh + 8 * mm, W - bw / 2, y + bh + 8 * mm, strokeColor=GREY, strokeWidth=1.2))
    for i, lab in enumerate(divs):
        x = i * (bw + gap)
        d.add(Line(x + bw / 2, y + bh + 8 * mm, x + bw / 2, y + bh, strokeColor=GREY, strokeWidth=1.2))
        d.add(Rect(x, y, bw, bh, rx=4, ry=4, fillColor=GREEN, strokeColor=None))
        for j, ln in enumerate(lab.split('\n')):
            d.add(String(x + bw / 2, y + bh / 2 + 2 - j * 9, ln, fontName='Sans-Bold', fontSize=7.6, fillColor=colors.white, textAnchor='middle'))
    return KeepTogether([d, Spacer(1, 10)])


def dashboard_sketch():
    """Wireframe of the owner's home screen on a phone"""
    W, H = 70 * mm, 120 * mm
    d = Drawing(W, H)
    d.add(Rect(0, 0, W, H, rx=8, ry=8, fillColor=colors.white, strokeColor=NAVY, strokeWidth=1.5))
    d.add(Rect(0, H - 11 * mm, W, 11 * mm, rx=8, ry=8, fillColor=NAVY, strokeColor=None))
    d.add(String(4 * mm, H - 7 * mm, 'Good morning, Jean', fontName='Sans-Bold', fontSize=7.5, fillColor=colors.white))
    d.add(String(W - 4 * mm, H - 7 * mm, 'Today ▾', fontName='Sans', fontSize=6.5, fillColor=colors.white, textAnchor='end'))
    kp = [('Total sales', 'RWF 5.8M', '▲ 12%', GREEN), ('Cash collected', 'RWF 4.1M', '▲ 4%', GREEN), ('Money owed to us', 'RWF 66M', '▼ 2%', GREEN), ('Stock value', 'RWF 1.17B', '— 0%', GREY)]
    cw = (W - 9 * mm) / 2; ch = 15 * mm
    for i, (a, b, c, col) in enumerate(kp):
        x = 3 * mm + (i % 2) * (cw + 3 * mm); y = H - 14 * mm - (i // 2 + 1) * (ch + 2 * mm)
        d.add(Rect(x, y, cw, ch, rx=3, ry=3, fillColor=LIGHT, strokeColor=LINE))
        d.add(String(x + 2 * mm, y + ch - 4.5 * mm, a, fontName='Sans', fontSize=5.6, fillColor=GREY))
        d.add(String(x + 2 * mm, y + ch - 9.5 * mm, b, fontName='Sans-Bold', fontSize=8, fillColor=NAVY))
        d.add(String(x + 2 * mm, y + 2 * mm, c, fontName='Sans-Bold', fontSize=5.8, fillColor=col))
    y0 = H - 14 * mm - 2 * (ch + 2 * mm) - 6.5 * mm
    d.add(String(3 * mm, y0, 'Needs your attention (6)', fontName='Sans-Bold', fontSize=6.8, fillColor=NAVY))
    for k, (t, col) in enumerate([('PO-00010 · Kigali Steel · RWF 5M', AMBER), ('Discount 11.9% · INV-02027', AMBER), ('Rebero Villas is over budget', RED)]):
        yy = y0 - 6 * mm - k * 8.5 * mm
        d.add(Rect(3 * mm, yy - 1 * mm, W - 6 * mm, 7.3 * mm, rx=2, ry=2, fillColor=colors.white, strokeColor=LINE))
        d.add(Rect(3 * mm, yy - 1 * mm, 1.3 * mm, 7.3 * mm, fillColor=col, strokeColor=None))
        d.add(String(6 * mm, yy + 2.2 * mm, t, fontName='Sans', fontSize=5.6, fillColor=colors.black))
        if k < 2:
            d.add(Rect(W - 21 * mm, yy + 0.3 * mm, 8 * mm, 4.5 * mm, rx=1.5, ry=1.5, fillColor=GREEN, strokeColor=None))
            d.add(String(W - 17 * mm, yy + 1.7 * mm, '✓', fontName='Sans-Bold', fontSize=6, fillColor=colors.white, textAnchor='middle'))
            d.add(Rect(W - 12 * mm, yy + 0.3 * mm, 8 * mm, 4.5 * mm, rx=1.5, ry=1.5, fillColor=colors.white, strokeColor=RED))
            d.add(String(W - 8 * mm, yy + 1.7 * mm, '✕', fontName='Sans-Bold', fontSize=6, fillColor=RED, textAnchor='middle'))
    yb = y0 - 33 * mm
    d.add(String(3 * mm, yb, 'Divisions', fontName='Sans-Bold', fontSize=6.8, fillColor=NAVY))
    for k, (t, st, col) in enumerate([('Construction', 'Problem', RED), ('Hardware', 'Good', GREEN), ('Trading', 'Watch', AMBER)]):
        yy = yb - 6 * mm - k * 6.5 * mm
        d.add(Rect(3 * mm, yy - 1 * mm, W - 6 * mm, 5.5 * mm, rx=2, ry=2, fillColor=LIGHT, strokeColor=None))
        d.add(String(5 * mm, yy + 0.9 * mm, t, fontName='Sans-Bold', fontSize=5.8, fillColor=colors.black))
        d.add(String(W - 5 * mm, yy + 0.9 * mm, '● ' + st, fontName='Sans-Bold', fontSize=5.8, fillColor=col, textAnchor='end'))
    d.add(Rect(0, 0, W, 8 * mm, fillColor=LIGHT, strokeColor=None))
    for k, t in enumerate(['Home', 'Approvals', 'Sell/Stock', 'Reports', 'More']):
        d.add(String((k + 0.5) * W / 5, 3 * mm, t, fontName='Sans', fontSize=5.2, fillColor=NAVY if k == 0 else GREY, textAnchor='middle'))
    return d


def footer(canv, doc):
    canv.saveState()
    w, h = A4
    canv.setFillColor(NAVY); canv.rect(0, h - 4, w, 4, stroke=0, fill=1)
    canv.setFont('Sans', 7.5); canv.setFillColor(GREY)
    canv.drawString(20 * mm, 11 * mm, 'Cunga Stock Enterprise Edition · User Manual · Multivariate Business Company Ltd')
    canv.drawRightString(w - 20 * mm, 11 * mm, f'Page {doc.page}')
    canv.restoreState()


def cover(canv, doc):
    canv.saveState()
    w, h = A4
    canv.setFillColor(NAVY); canv.rect(0, 0, w, 70 * mm, stroke=0, fill=1)
    canv.setFillColor(GREEN); canv.rect(0, 70 * mm, w, 3, stroke=0, fill=1)
    canv.setFillColor(colors.white); canv.setFont('Sans', 11)
    canv.drawCentredString(w / 2, 45 * mm, 'Prepared for')
    canv.setFont('Sans-Bold', 14); canv.drawCentredString(w / 2, 37 * mm, 'Multivariate Business Company Ltd (MVBC)')
    canv.setFont('Sans', 10.5); canv.drawCentredString(w / 2, 30 * mm, 'Gasabo, Gisozi, Kigali, Rwanda')
    canv.setFillColor(colors.HexColor('#CBD5E1')); canv.setFont('Sans', 9)
    canv.drawCentredString(w / 2, 18 * mm, f'Version 1.0 · {date.today().strftime("%d %B %Y")}')
    canv.restoreState()


def build(out):
    doc = Doc(out, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=20 * mm, bottomMargin=20 * mm,
              title='Cunga Stock Enterprise — User Manual', author='Cunga Stock', subject='User manual for Multivariate Business Company Ltd')
    frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id='f')
    doc.addPageTemplates([PageTemplate(id='cover', frames=[frame], onPage=cover), PageTemplate(id='main', frames=[frame], onPage=footer)])
    st = []

    # ───────────── Cover ─────────────
    st += [Spacer(1, 18 * mm), Image('public/brand/cunga-stock-enterprise-logo.png', width=70 * mm, height=70 * mm * 881 / 970)]
    pill = Table([[Paragraph('ENTERPRISE EDITION', ParagraphStyle('p', fontName='Sans-Bold', fontSize=10, textColor=colors.white, alignment=TA_CENTER))]],
                 colWidths=[62 * mm], rowHeights=[9 * mm])
    pill.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, -1), GREEN), ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'), ('ROUNDEDCORNERS', [12, 12, 12, 12])]))
    st += [Spacer(1, 4 * mm), pill, Spacer(1, 12 * mm),
           P('User Manual', ParagraphStyle('ct', fontName='Sans-Bold', fontSize=30, leading=36, textColor=NAVY, alignment=TA_CENTER)),
           P('How the system works — for the owner, managers, accountants, cashiers, storekeepers and site supervisors',
             ParagraphStyle('cs', fontName='Sans', fontSize=11, leading=16, textColor=GREY, alignment=TA_CENTER)),
           NextPageTemplate('main'), PageBreak()]

    # ───────────── Contents ─────────────
    toc = TableOfContents(); toc.levelStyles = [S['toc1'], S['toc2']]; toc.dotsMinLevel = 0
    st += [P('Contents', ParagraphStyle('toch', parent=S['h1'])), toc, PageBreak()]

    # ───────────── 1. Introduction ─────────────
    st += H1('1. Introduction')
    st += [P('Cunga Stock Enterprise is the management system of MVBC. It brings the four businesses of the group into one place, '
             'so that each division runs its daily work (selling, buying, stock, projects, deliveries) and the owner sees how every '
             'business is doing — in under a minute, on his phone.'),
           org_chart(),
           H2('1.1 What the system does'),
           *bullets(['<b>Records the daily work</b> of each division: sales at the shop counter, orders, purchases, goods received, stock moves, milling, projects, contracts, labour and deliveries.',
                     '<b>Keeps stock and money right automatically</b>: every sale lowers stock, every payment lowers what the customer owes, every material issued to a site adds to the project cost.',
                     '<b>Sends risky decisions to the owner</b>: big purchases, big discounts, price changes, write-offs and credit beyond a customer\'s limit wait for his approval.',
                     '<b>Shows what needs attention</b>: late payers, low stock, projects over budget, late shipments and cash differences come to the top by themselves.',
                     '<b>Produces reports</b> (sales, profit &amp; loss, stock, money owed, project costs) as PDF or Excel, and prints receipts, invoices and delivery notes.']),
           H2('1.2 Who uses it'),
           table([['Role', 'Works on', 'Typical device'],
                  ['Owner (CEO)', 'Everything; approvals; users and settings', 'Phone'],
                  ['Accountant', 'Money in all divisions; reports', 'Computer'],
                  ['Division manager', 'Runs one (or more) divisions', 'Computer or tablet'],
                  ['Storekeeper', 'Stock in warehouses and shops', 'Tablet or phone'],
                  ['Cashier / Sales', 'The shop counter (point of sale)', 'Computer or tablet at the till'],
                  ['Site supervisor', 'His construction sites', 'Phone']], [42, 85, 43]),
           box('<b>Plain words.</b> The system says <i>“Money owed to us”</i> instead of “accounts receivable” and <i>“Money we owe”</i> instead of “payables”. '
               'Amounts are shown as <b>RWF 1,250,000</b> and dates as <b>30 Nov 2026</b>.', 'navy')]

    # ───────────── 2. Getting started ─────────────
    st += H1('2. Getting started')
    st += [H2('2.1 Signing in'),
           *steps(['Open the app address in a browser (Chrome on Android, Safari on iPhone, any browser on a computer).',
                   'Type your <b>email</b> and <b>password</b> and tap <b>Sign in</b>.',
                   'You land on your home screen: the company overview for the owner and the accountant, your division\'s dashboard for everyone else.']),
           box('<b>No account yet, or forgot your password?</b> Accounts are created by the owner in <i>Admin › Users &amp; roles</i>. '
               'The owner gives you a first password by phone and can set a new one at any time.', 'info'),
           H2('2.2 Installing the app on a phone'),
           P('Cunga Stock installs like a normal app and opens full screen from the home screen.'),
           *bullets(['<b>Android (Chrome):</b> tap <b>Install app</b> in the menu (or the banner on the home screen) and confirm.',
                     '<b>iPhone (Safari):</b> tap <b>Share</b> at the bottom, then <b>Add to Home Screen</b>.']),
           H2('2.3 Finding your way around'),
           table([['Part of the screen', 'What it is for'],
                  ['Menu (left on computers; ☰ on phones)', 'All the pages you are allowed to open, grouped by division and by area (Customers & stock, Money, Reports, Admin).'],
                  ['Bottom bar (phones)', 'Home · Approvals · Sell or Stock or Sites (depends on your job) · Reports · More.'],
                  ['Division switcher (top left)', 'Jump between the company overview and each division dashboard you have access to.'],
                  ['Search (top; Ctrl + K)', 'Find a customer, product, invoice, project, supplier or shipment by name or number.'],
                  ['Bell', 'Notifications: approvals, decisions on your requests, low stock, material requests, cash differences.'],
                  ['Sun / moon', 'Light or dark display.'],
                  ['Your initials', 'Your role and divisions; sign out.']], [52, 118]),
           H2('2.4 Common screen patterns'),
           *bullets(['<b>Lists</b> are tables on a computer and cards on a phone. Tap a row or card to open it.',
                     '<b>Buttons you can\'t use are hidden.</b> If you don\'t see a button, your role doesn\'t allow that action.',
                     '<b>Forms</b> say what is wrong under each field in red. Nothing is saved until the form is correct.',
                     '<b>Green / amber / red labels</b> always come with an icon and a word (Good, Watch, Problem, Overdue…), never colour alone.',
                     '<b>Period switch</b> — Today · This week · This month · Custom — sets the dates of dashboards and reports.'])]

    # ───────────── 3. Accounts and roles ─────────────
    st += H1('3. Roles, accounts and access')
    st += [P('What a person can see and do depends on two things: their <b>role</b> (what they may do) and their <b>divisions</b> (where they may do it). '
             'Both are set by the owner. The rules are enforced by the database itself, so a person cannot reach another division\'s data even by '
             'typing an address or using other software.'),
           table([['Role', 'Sees', 'Can do', 'Cannot do'],
                  ['Owner', 'All divisions', 'Everything: approve, manage users, change settings, all reports', '—'],
                  ['Accountant', 'All divisions', 'Payments in and out, expenses, cash counts, money owed, reports, activity log', 'Approve; manage users; sell'],
                  ['Division manager', 'Only his division(s)', 'Run the division: sell, buy, receive, transfer, count, products and prices, projects, contracts, deliveries; division reports', 'See other divisions; approve'],
                  ['Storekeeper', 'Stock of his division(s)', 'Receive goods, transfer stock, count stock, request write-offs, milling, deliveries, issue site materials', 'Sell; see finance'],
                  ['Cashier / Sales', 'His division\'s sales', 'Point of sale, take payments, customers, end-of-day cash count, print receipts', 'Change prices; stock moves'],
                  ['Site supervisor', 'Only his construction sites', 'Request materials, log progress, attendance, site expenses', 'See sales, prices, other sites']],
                 [28, 30, 72, 40]),
           H2('3.1 Demo accounts'),
           P('For training and testing the system comes with nine demo accounts. They all use the password <b>Demo@2026</b>. '
             'On the demo version, the sign-in page has a <b>Try a demo account</b> button for each one.'),
           table([['Email', 'Role', 'Divisions'],
                  ['owner@demo.cungastock.rw', 'Owner', 'All'],
                  ['accountant@demo.cungastock.rw', 'Accountant', 'All'],
                  ['construction@demo.cungastock.rw', 'Division manager', 'Construction & Real Estate'],
                  ['hardware@demo.cungastock.rw', 'Division manager', 'Hardware Supply'],
                  ['trading@demo.cungastock.rw', 'Division manager', 'Commodity Trading'],
                  ['oil@demo.cungastock.rw', 'Division manager', 'Industrial Products'],
                  ['cashier@demo.cungastock.rw', 'Cashier', 'Hardware Supply'],
                  ['store@demo.cungastock.rw', 'Storekeeper', 'Hardware Supply + Commodity Trading'],
                  ['site@demo.cungastock.rw', 'Site supervisor', 'Construction (Kibagabaga and Rebero sites)']], [70, 40, 60]),
           box('<b>Production:</b> the demo buttons are switched off on the live system, and real staff get their own accounts.', 'warn')]

    # ───────────── 4. How the system works ─────────────
    st += H1('4. How the system works — the key ideas')
    st += [H2('4.1 Everything belongs to a division'),
           P('Every sale, product, location, payment, expense and project belongs to one of the four divisions. Customers and suppliers are shared '
             'by the whole group: one customer has one combined balance, which can also be seen division by division.'),
           H2('4.2 Stock moves — it is never typed in'),
           P('Stock changes only through real events, and every change is kept forever: goods received, a sale, a transfer, an issue to a site, a milling run, '
             'a count correction or a write-off. Stock on hand is the total of these moves. A mistake is corrected with a new move, never by editing history.'),
           flow(['Goods received\n+ stock', 'Transfer\nshop ↔ warehouse', 'Sale\n− stock', 'Count / write-off\n± (approved)'], colors_=[GREEN, NAVY, NAVY, AMBER],
                note='Each move records who, when, where, how much, the cost, and (for commodities) the grade and batch.'),
           H2('4.3 The owner approves risky actions'),
           P('Some actions do not happen straight away. They go to the owner\'s <b>Approvals</b> queue, and stock or money only moves after he approves.'),
           table([['Action', 'Needs approval when…', 'After approval'],
                  ['Purchase order', 'Total above RWF 1,000,000', 'The order can be received'],
                  ['Discount on a sale', 'Above 5% of the sale', 'The sale completes; stock and payment are recorded'],
                  ['Credit sale', 'It takes the customer over his credit limit', 'The sale completes on the customer\'s account'],
                  ['Price change', 'Always (except the first prices of a new product)', 'New prices apply'],
                  ['Write-off', 'Always', 'Stock goes down'],
                  ['Stock count difference', 'When counted ≠ expected', 'Stock is corrected to what was counted']], [42, 70, 58]),
           flow(['Staff does the\naction', 'Request goes to\nthe owner', 'Owner taps\nApprove / Reject', 'Stock / money\nmoves (or not)', 'Requester gets\na notification'],
                colors_=[NAVY, AMBER, GREEN, NAVY, BLUE]),
           box('All limits (RWF 1,000,000, 5%, which approvals are on) are changed by the owner in <b>Admin › Settings</b>. '
               'The owner\'s own actions never wait. A rejection always needs a short reason, which the requester sees.', 'info'),
           H2('4.4 Money is linked to what it pays'),
           P('A payment is attached to what it pays: an invoice, an instalment of a house sale, monthly rent, or a supplier bill. That is how the system knows '
             'who owes what, since when, and who is late. A customer may also pay “on account”: the money pays his <b>oldest</b> invoices and instalments first.'),
           *bullets(['Payment methods: Cash, MTN MoMo, Airtel Money, Bank transfer, Cheque — and Credit (the unpaid part stays on the customer\'s account).',
                     'One sale can be paid in several ways (e.g. part cash, part MoMo).',
                     '<b>Overdue</b> = past the due date. Ageing shows how old the debt is: 0–30, 31–60, 61–90 and 90+ days.']),
           H2('4.5 Division health: Good, Watch, Problem'),
           P('Each division gets a status on the owner\'s dashboard, worked out from simple rules:'),
           table([['Rule', 'Watch', 'Problem'],
                  ['Sales compared with the previous period', 'Down 10% or more', 'Down 30% or more'],
                  ['Money overdue', 'RWF 1,000,000 or more', 'RWF 10,000,000 or more'],
                  ['Items out of stock', '1 or more', '5 or more'],
                  ['Construction projects', 'A project at risk or over budget', 'A project more than 10% over budget'],
                  ['Import shipments', 'A shipment is late', '—']], [70, 50, 50]),
           H2('4.6 Every change is recorded'),
           P('The <b>Activity log</b> keeps who did what and when, with the values before and after each change. Notifications (the bell) tell people about '
             'approvals, decisions, low stock, material requests and cash differences.')]

    # ───────────── 5. Owner ─────────────
    sketch = Table([[dashboard_sketch(), [P("The home screen answers the owner's questions in under a minute:", 'body'),
                                          *bullets(['<b>How much did we sell?</b> — Total sales, with ▲/▼ compared with the previous period.',
                                                    '<b>How much cash came in?</b> — Cash collected (cash, MoMo, bank).',
                                                    '<b>Who owes us?</b> — Money owed to us (invoices and instalments).',
                                                    '<b>What is in stock?</b> — Stock value at cost.',
                                                    '<b>What needs me now?</b> — the attention list, most urgent first.',
                                                    '<b>How is each business doing?</b> — one Good / Watch / Problem card per division.'])]]],
                   colWidths=[75 * mm, 95 * mm])
    sketch.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 0)]))
    st += [PageBreak(), KeepTogether([P('5. Owner — Central Admin', 'h1'), sketch]), Spacer(1, 8),
           H2('5.1 The company overview (Home)'),
           *steps(['Choose the period at the top: <b>Today</b>, <b>This week</b>, <b>This month</b> or <b>Custom</b>. “Today” is compared with yesterday at the same time of day.',
                   'Read the four headline cards. Tap a card for the detail (sales report, payments, money owed, stock).',
                   'Work through <b>Needs your attention</b>: approvals (approve or reject right in the list), cash differences, late payers (top 5), projects over budget or behind, late shipments, items low or out of stock.',
                   'Look at the <b>division cards</b>. Each shows its status, the reason, and its three key numbers. Tap a card to open that division\'s dashboard.',
                   'Scroll down for the group detail: sales by division over time, profit margin per division, cash position (cash, mobile money, bank), top customers, top products and biggest debtors.']),
           H2('5.2 Approvals'),
           *steps(['Open <b>Approvals</b> (or tap a request in the attention list or a notification).',
                   'Tap a request to see why it needs you (e.g. “discount 11.9%, limit 5%”, old and new prices, the supplier and order total).',
                   'Tap <b>Approve</b> — it takes effect at once — or <b>Reject</b> and write a short reason.',
                   'Use the tabs <b>Waiting · Approved · Rejected · All</b> for the full history.']),
           H2('5.3 Users and roles'),
           *steps(['Open <b>Admin › Users &amp; roles</b> and tap <b>Add user</b>.',
                   'Enter the name, email and phone; choose the <b>role</b>.',
                   'Tick the <b>divisions</b> (not needed for owner and accountant, who see all). For a site supervisor, tick his <b>construction sites</b>.',
                   'Keep or generate the <b>first password</b> and give it to the person privately. Save.',
                   'To change a role, reset a password or <b>deactivate</b> someone who left, tap the person in the list.']),
           P('The <b>Roles</b> tab shows exactly what each role can do.'),
           H2('5.4 Reports, activity log and settings'),
           *bullets(['<b>Reports &amp; exports</b> — see chapter 12.', '<b>Activity log</b> — search who did what, when; tap an entry to see what changed.',
                     '<b>Settings</b> — company details, approval limits, VAT, lists, health rules — see chapter 14.'])]

    # ───────────── 6. Accountant ─────────────
    st += H1('6. Accountant')
    st += [P('The accountant sees all divisions, for money. The pages are under <b>Money</b> in the menu.'),
           table([['Page', 'What you do there'],
                  ['Payments', 'All money in and out with filters (division, direction, method, dates) and totals. Record a payment: from a customer (on account — pays oldest debts first), to a supplier, or other.'],
                  ['Expenses', 'Record spending per division and category (transport, fuel, salaries, rent…) with a photo of the receipt; see totals by category.'],
                  ['Cash counts', 'End-of-day count per shop: the system shows the cash expected from that day\'s cash sales and cash expenses; enter what was counted. Differences above the tolerance go to the owner.'],
                  ['Money owed to us', 'Every customer who owes, by division, with ageing (0–30 / 31–60 / 61–90 / 90+) and overdue amounts. Export PDF or Excel.'],
                  ['Money we owe', 'Open supplier bills and ageing. Pay a bill from here.']], [35, 135]),
           P('The accountant also opens <b>Reports</b> (sales, profit &amp; loss, stock, project costs) and the <b>Activity log</b>. '
             'The accountant cannot approve requests or create users.')]

    # ───────────── 7. Hardware ─────────────
    st += H1('7. Hardware Supply')
    st += [P('Two shops (Gisozi and Kimironko) and a warehouse (Gikondo). The division manager runs it; the cashier sells; the storekeeper handles stock.'),
           H2('7.1 Point of sale (cashier)'),
           flow(['Choose shop', 'Add products\n(tap or scan)', 'Customer &\ndiscount', 'Payment(s)', 'Complete &\nprint receipt'], colors_=[NAVY, NAVY, NAVY, GREEN, GREEN]),
           *steps(['Open <b>Point of sale</b> and check the <b>shop</b> at the top (it is remembered).',
                   'Add products: tap a product tile, type in the search box, or <b>scan</b> the barcode (USB scanner or the phone camera with <b>Scan</b>). Each tile shows the price and how many are left in this shop.',
                   'In the cart, change quantities with − / +, and choose the <b>unit</b> when a product sells in several (e.g. bag or tonne of cement).',
                   'Choose the <b>customer</b>. Leave “Walk-in customer” for cash buyers; for a contractor, pick him — his price level (Wholesale, Contractor) applies automatically.',
                   'Enter a <b>discount</b> if any. Above 5% the screen warns that the owner must approve.',
                   'Enter the <b>payment</b>: choose the method and amount, or tap <b>Exact amount</b>. Tap <b>Split payment</b> to add a second method. The change to give is shown.',
                   'Anything not paid goes on the customer\'s account (credit) — a customer must be chosen for this.',
                   'Optionally type the <b>EBM receipt number</b>. Tap <b>Complete sale</b>, then <b>Print last receipt</b> (80 mm).']),
           box('<b>No internet?</b> Keep selling. The sale is saved on the device (“Saved offline”) and sent automatically when the connection returns. '
               'A sale is never recorded twice. If the server refuses a queued sale (for example, not enough stock), it stays in the list with the reason.', 'ok'),
           H2('7.2 Inventory'),
           *bullets(['<b>By product</b>: stock on hand, reorder level and value, with Low / Out labels. Tick “Low or out only” to see what to reorder.',
                     '<b>By location</b>: what is in each shop and the warehouse.', '<b>Movements</b>: every stock change with its type, who and when.',
                     '<b>Write off</b> damaged or lost stock with a reason — it goes to the owner for approval.']),
           H3('Stock count'),
           *steps(['Open the <b>Counts</b> tab and tap <b>Start a count</b>; choose the shop or warehouse. The list fills with what the system expects.',
                   'Walk the shelves and type what you count. Leave a line empty when it matches.',
                   'Tap <b>Finish count</b>. Differences go to the owner; after approval, stock is corrected.']),
           H2('7.3 Purchasing and suppliers'),
           flow(['Purchase order', 'Owner approval\n(above limit)', 'Receive goods\n(partial OK)', 'Supplier bill', 'Pay the bill'], colors_=[NAVY, AMBER, GREEN, NAVY, GREEN]),
           *steps(['<b>New purchase order</b>: supplier, where to deliver, currency (RWF or USD with the exchange rate), products, quantities and costs.',
                   'Orders above the limit wait for the owner; others are approved at once.',
                   'When goods arrive, open the order and tap <b>Receive goods</b>; enter what actually came (part deliveries are fine) and the supplier\'s invoice number. Stock goes up at the order cost.',
                   'A <b>supplier bill</b> is created; pay it from the <b>Supplier bills</b> tab when due.']),
           P('<b>Receive without order</b> is for small or local purchases: choose the supplier, the products and costs, and whether it was paid on the spot.'),
           H2('7.4 Customer accounts'),
           P('Contractors and regular customers with their credit limit, how much of it is used, what is overdue, and ageing — worst first. Tap a customer for '
             'his statement (chapter 11).'),
           H2('7.5 Stock transfers'),
           *steps(['Open <b>Stock transfers</b> and tap <b>Transfer</b>.', 'Choose <b>From</b> and <b>To</b>: another shop or warehouse, or a <b>construction site</b>.',
                   'Add products and quantities (the available stock is shown). Confirm.']),
           box('Stock sent to a construction site leaves Hardware stock and its cost is added to that project (chapter 9). This is usually done from an approved material request.', 'info'),
           H2('7.6 Products and prices'),
           *bullets(['<b>Products &amp; prices</b> lists the catalogue of each division with prices per level (Retail, Wholesale, Contractor / Special).',
                     'Add a product: name, SKU, barcode, category, counting unit, VAT, reorder level; then its first prices and extra units (box, bag, tonne…).',
                     'Changing prices sends a request to the owner, with the reason.'])]

    # ───────────── 8. Trading ─────────────
    st += H1('8. Commodity Trading')
    st += [P('Beans, maize and Kawunga flour, and imported rice. Stock is kept in kilograms, by <b>grade</b> (1, 2, 3) and <b>batch</b>; it can be sold by bag (25 or 50 kg) or tonne.'),
           H2('8.1 Imports and local purchases'),
           flow(['Ordered', 'Shipped', 'At port', 'Clearing', 'In warehouse'], colors_=[GREY, BLUE, BLUE, AMBER, GREEN],
                note='A shipment is marked late when its expected arrival date has passed and it is not yet in the warehouse.'),
           *steps(['<b>New import</b>: supplier, country, port, container number, dates, warehouse, currency and exchange rate.',
                   'Add the <b>goods</b>: product, grade, quantity (kg) and price per kg.',
                   'As it travels, tap <b>Mark as …</b> to move it to the next step; change the expected date if it moves.',
                   'Add every <b>cost</b> as it is paid: freight, customs &amp; duties, clearing agent, inland transport, insurance, storage.',
                   'When it arrives, tap <b>Receive into warehouse</b>. The rice enters stock at its <b>landed cost per kg</b>.']),
           box('<b>Landed cost per kg</b> = (goods value × exchange rate + freight + customs + clearing + transport + insurance + storage) ÷ kilograms. '
               'Each sale then shows the real margin.', 'navy'),
           P('Local purchases from farmers and cooperatives are entered in <b>Purchasing</b> with <b>Receive without order</b> (often paid on the spot in cash or MoMo).'),
           H2('8.2 Warehouse stock'),
           P('Stock per product, grade, batch and warehouse, in kg, with bags and tonnes shown. Sales without a batch number take the <b>oldest batch first</b>.'),
           H2('8.3 Maize milling (Kayonza plant)'),
           flow(['Maize grain\n(kg in)', 'Milling run', 'Kawunga flour\n(main product)', 'Bran / by-products', 'Yield % and\nloss'], colors_=[NAVY, NAVY, GREEN, GREEN, AMBER]),
           *steps(['Open <b>Maize milling</b> and tap <b>Record milling run</b>.', 'Choose the plant and date, and enter the maize put in (kg).',
                   'Enter what came out: Kawunga flour (main) and bran. The yield % and loss are shown while you type.',
                   'Save. Grain stock goes down; flour and bran go up at their cost.']),
           P('The page shows the last 30 days: maize milled, flour produced, average yield and losses.'),
           H2('8.4 Sales and distribution'),
           *steps(['Open <b>Sales &amp; distribution</b> and tap <b>New order</b>.', 'Choose the customer and the warehouse; add products by bag or tonne, with the grade.',
                   'For regional exports tick <b>Export</b> and type the destination (e.g. Goma, DRC).', 'Enter any payment now, or leave it on account. Save.']),
           H2('8.5 Landed cost and margin'),
           P('For each shipment: goods value, every cost and the landed cost per kg. For each product: kilograms sold, selling price per kg, cost per kg and margin, '
             'for the chosen period — exportable to PDF and Excel.')]

    # ───────────── 9. Construction ─────────────
    st += H1('9. Construction & Real Estate')
    st += [H2('9.1 Projects and sites'),
           P('Each project has a site, a client (if any), dates, a <b>budget</b> and <b>phases</b>. The <b>actual cost</b> adds up by itself:'),
           flow(['Materials issued\nfrom Hardware', 'Labour\n(attendance)', 'Site expenses', 'Actual cost vs\nbudget'], colors_=[NAVY, NAVY, NAVY, GREEN]),
           table([['Status', 'Meaning'],
                  ['On track', 'Spending and progress go together, and the end date is not passed.'],
                  ['At risk', 'The end date passed before 100%, or progress is well behind the time used, or spending is well ahead of progress (more than 15 points).'],
                  ['Over budget', 'Actual cost is above the budget.']], [30, 140]),
           P('Open a project to see the budget, actual cost, what is left, % spent against % done, the phases, the progress log, materials issued, site expenses and workers.'),
           H2('9.2 Site materials'),
           flow(['Supervisor\nrequests', 'Manager\napproves', 'Storekeeper issues\nfrom Hardware', 'Hardware stock −\nproject cost +'], colors_=[NAVY, AMBER, GREEN, GREEN]),
           *steps(['<b>Site supervisor</b>: open <b>Site materials</b>, tap <b>Request materials</b>, choose the project and pick products from the Hardware catalogue (or describe what to buy outside), with quantities and the date needed.',
                   '<b>Construction manager</b>: approve or reject (with a reason).',
                   '<b>Storekeeper / Hardware</b>: tap <b>Issue from Hardware stock</b> and choose the warehouse. For outside purchases, tap <b>Mark as bought</b> with the amount — it becomes a project expense.']),
           H2('9.3 Progress log (site supervisor)'),
           P('On a project tap <b>Log progress</b>: choose the phase (or the whole project), the % done, write what was done and add a photo. Project progress updates from its phases.'),
           H2('9.4 Properties and units'),
           P('Buildings with their units (apartments, shops), houses and plots, each with its size, sale price or rent, and status: '
             '<b>Available · Reserved · Sold · Rented</b>. From an available unit you can start a contract.'),
           H2('9.5 Clients and contracts'),
           *bullets(['<b>Sale</b>: price, deposit and number of monthly instalments. The system creates the schedule (deposit on the start date, then one instalment a month).',
                     '<b>Rental</b>: monthly rent, start and end dates, optional deposit; one rent line per month.',
                     'Open a contract to see each due date, what was paid, the balance and <b>Overdue</b> lines; tap <b>Record payment</b> on a line; upload the signed contract (PDF or photo).']),
           H2('9.6 Labour and site expenses'),
           *bullets(['<b>Workers</b>: workers and subcontractors with their trade, project and pay (per day, per week or per task).',
                     '<b>Attendance</b>: choose the project and date, then tap <b>Present</b>, <b>Half day</b> or <b>Absent</b> for each worker — large buttons made for phones.',
                     '<b>Pay</b>: shows what each worker is owed; <b>Pay everyone</b> records the payments (cash or MoMo) and marks those days paid.',
                     '<b>Site expenses</b>: transport, fuel, food… with a photo of the receipt, charged to the project.'])]

    # ───────────── 10. Industrial ─────────────
    st += H1('10. Industrial Products (cooking oil)')
    st += [table([['Page', 'What it shows / what you do'],
                  ['Product catalogue', 'Every brand × pack size (1 L, 3 L, 5 L, 20 L, bulk) with its price at each level, carton size and stock (Good / Low / Out).'],
                  ['Orders', 'Orders from distributors, supermarkets and hotels: sold by bottle, jerrycan, carton or litre; status of payment and delivery. New order works as in Trading.'],
                  ['Stock by pack size', 'Stock per warehouse grouped by brand and pack, with low-stock alerts.'],
                  ['Distributor accounts', 'Balances, credit limits, overdue and ageing of distributors and other trade customers.'],
                  ['Deliveries', 'Truck, driver, route and destination; status Pending → On the road → Delivered (or Not delivered).']], [38, 132]),
           H2('10.1 Delivering an order'),
           flow(['Order saved', 'Plan delivery\n(truck, driver)', 'On the road', 'Delivered:\nname + photo'], colors_=[NAVY, NAVY, BLUE, GREEN]),
           *steps(['In <b>Deliveries</b> tap <b>Plan a delivery</b>, choose the order, vehicle, driver, phone, route and date.', 'When the truck leaves, tap <b>On the road</b>.',
                   'At the customer, tap <b>Delivered</b>: type who received the goods and take a photo of the signed note (proof of delivery). Or tap <b>Not delivered</b> with the reason.',
                   'Print the <b>delivery note</b> for the driver from the order or the delivery.'])]

    # ───────────── 11. Shared ─────────────
    st += H1('11. Customers, suppliers and payments')
    st += [H2('11.1 Customers'),
           *bullets(['One list for the whole group, with what each customer owes (in the divisions you can see) and whether he is late.',
                     'Add a customer: name, type (contractor, shop, supermarket, hotel, distributor…), phone in +250 format, TIN, price level, <b>credit limit</b> and payment terms (days).',
                     'Open a customer for: what he owes per division, ageing, the <b>statement</b> for any period (opening balance, invoices, instalments, payments, running balance, closing balance — export to PDF/Excel), <b>Receive payment</b>, and Call / WhatsApp buttons.']),
           H2('11.2 Suppliers'),
           P('One list for the group with country, currency and what we owe each supplier. Supplier bills come from goods received and import shipments.'),
           H2('11.3 Payments, expenses and cash'),
           P('See chapter 6. Cashiers and managers record payments for their own division; the accountant and the owner see all.')]

    # ───────────── 12. Reports, printing ─────────────
    st += H1('12. Reports, exports and printing')
    st += [table([['Report', 'Contents'],
                  ['Sales', 'Sales per day (chart), per product with cost and margin, and by payment method.'],
                  ['Profit & loss', 'Sales, cost of goods sold, gross profit and margin, expenses by category, site labour, project materials, net profit.'],
                  ['Stock', 'Stock on hand and value per product and division, low and out-of-stock items.'],
                  ['Money owed to us', 'Customers by division with ageing and overdue.'],
                  ['Money we owe', 'Suppliers with ageing and overdue.'],
                  ['Project costs', 'Budget, materials, labour, expenses, actual cost, % spent, % done and status per project.']], [38, 132]),
           *steps(['Open <b>Reports</b> and choose the tab.', 'Choose the period and, if you see several, the division.', 'Tap <b>PDF</b> or <b>Excel</b> to download (needs the export permission).']),
           H2('12.1 Printed documents'),
           table([['Document', 'Size', 'Where'],
                  ['Receipt', '80 mm thermal roll', 'Point of sale (Print last receipt) or a sale\'s page'],
                  ['Invoice', 'A4', 'A sale\'s page'],
                  ['Delivery note', 'A4', 'A sale\'s page or a delivery']], [40, 45, 85]),
           P('The print page opens the printer window by itself; choose the printer, or “Save as PDF”.')]

    # ───────────── 13. Offline ─────────────
    st += H1('13. Working with a weak or no connection')
    st += [*bullets(['The app opens even without internet (once it has been opened before on that device).',
                     'Dashboards and the shop product list show the last data seen on the device, with a banner: <b>“Offline — showing data from 10:42.”</b>',
                     'At the <b>point of sale</b>, sales made offline are saved on the device and sent automatically when the connection returns; a banner shows how many are waiting.',
                     'Other forms (purchases, transfers, settings…) need a connection: wait for it, then save.',
                     'When a new version of the app is published, a bar offers <b>Update now</b>; otherwise it updates when you leave the app.'])]

    # ───────────── 14. Settings ─────────────
    st += H1('14. Settings reference (owner)')
    st += [P('<b>Admin › Settings</b>. Changes apply at once to new work.'),
           table([['Setting', 'Default', 'Effect'],
                  ['Company name, TIN, address, phone, email, logo', 'MVBC details', 'Printed on receipts, invoices and reports'],
                  ['Purchase orders above', 'RWF 1,000,000', 'Bigger orders wait for the owner'],
                  ['Discounts above', '5%', 'Bigger discounts wait for the owner'],
                  ['Price changes / write-offs / credit over limit need approval', 'On', 'Switch each rule on or off'],
                  ['VAT rate; prices include VAT', '18%; yes', 'VAT shown on receipts and invoices'],
                  ['Default payment terms', '30 days', 'Due date of credit sales for new customers'],
                  ['Cash difference to flag', 'RWF 1,000', 'Cash counts beyond this alert the owner'],
                  ['Price levels', 'Retail, Wholesale, Contractor / Special', 'Names of the price levels'],
                  ['Payment methods', 'Cash, MTN MoMo, Airtel Money, Bank, Cheque, Credit', 'Names shown at the till'],
                  ['Bag sizes', '25 kg, 50 kg', 'Quick units for commodities'],
                  ['Expense categories', 'Transport, Fuel, Salaries…', 'Choices when recording expenses'],
                  ['Division health rules', 'See 4.5', 'When a division shows Watch or Problem'],
                  ['Document numbers', 'INV-, PO-, GRN-, SHP-…', 'Prefix of each document number']], [62, 50, 58]),
           P('<b>Admin › Locations</b>: add or close shops, warehouses, construction sites and plants. <b>Admin › Users &amp; roles</b>: chapter 5.3.')]

    # ───────────── 15. FAQ ─────────────
    st += H1('15. Questions and answers')
    faq = [('I can\'t see a page or a button.', 'Your role or divisions don\'t include it. Ask the owner.'),
           ('A sale says “waiting for approval”.', 'The discount is above the limit, or the customer would go over his credit limit. The owner decides; you get a notification.'),
           ('“Not enough stock” when selling.', 'The shop doesn\'t have that quantity. Check the stock page; the warehouse may need to transfer stock to the shop.'),
           ('I made a mistake in stock.', 'Stock history is never edited. Do a stock count of that place (differences are approved by the owner) or a write-off.'),
           ('A customer paid but still shows as owing.', 'Record the payment from the sale, the contract line, or the customer\'s page (“Receive payment”). Payments on account pay the oldest debts first.'),
           ('Where do I see who changed something?', 'Reports › Activity log (owner and accountant): search, and tap an entry to see the values before and after.'),
           ('Forgot password.', 'Ask the owner to set a new one in Users &amp; roles.'),
           ('The internet is down.', 'See chapter 13: keep selling at the till; other work waits for the connection.')]
    for q, a in faq:
        st.append(KeepTogether([P(f'<b>{q}</b>'), P(a), Spacer(1, 3)]))

    st += H1('16. Words used in the system')
    st += [table([['Word', 'Meaning'],
                  ['Division', 'One of the four businesses of MVBC.'],
                  ['Location', 'A shop, warehouse, construction site, plant or office.'],
                  ['Price level', 'Retail, Wholesale or Contractor / Special prices; each customer has one.'],
                  ['Money owed to us', 'What customers still have to pay (invoices, instalments, rent).'],
                  ['Money we owe', 'What we still have to pay suppliers.'],
                  ['Overdue', 'Past its due date and not paid.'],
                  ['Ageing', 'How old a debt is: 0–30, 31–60, 61–90, 90+ days.'],
                  ['Landed cost', 'Purchase price plus every cost of bringing goods into the warehouse, per kg.'],
                  ['Yield', 'Flour out ÷ grain in, in %.'],
                  ['Write-off', 'Removing damaged, expired or lost stock (owner approves).'],
                  ['Reorder level', 'Stock level at which a product is shown as low.'],
                  ['EBM number', 'Number of the RRA electronic billing receipt, typed on the sale.'],
                  ['Approval', 'A request that waits for the owner before it takes effect.']], [40, 130])]

    doc.multiBuild(st)


if __name__ == '__main__':
    build('docs/Cunga-Stock-Enterprise-User-Manual.pdf')
    print('docs/Cunga-Stock-Enterprise-User-Manual.pdf')
