# Makes herd.xlsx with a program other than ours. Run: python tests/fixtures/make-herd-xlsx.py
import datetime
import os
from openpyxl import Workbook

wb = Workbook()
ws = wb.active
ws.title = 'Herd'
ws.append(['Tag ID', 'Name', 'Date of Birth', 'Weight', 'Pregnant', 'Bought'])
ws.append(['T-001', 'Bessie', datetime.date(2021, 3, 1), 12000.000000000001, True, datetime.date(2024, 12, 31)])
ws['C2'].number_format = 'yyyy-mm-dd'
ws['F2'].number_format = 'mm-dd-yy'  # built-in format id 14
# row 3 left empty
ws['A4'] = '22-7'
ws['B4'] = 'Daisy & <Co>'
ws['D4'] = 450.5
ws['E4'] = False
ws['F4'] = datetime.date(2023, 7, 15)
ws['F4'].number_format = 'd "of" mmmm yyyy'
wb.create_sheet('Other').append(['not this one'])
wb.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'herd.xlsx'))
