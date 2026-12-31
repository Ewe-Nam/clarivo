-- See docs/blueprint/05-database.md and 08-accounting-rules.md.

-- seed (extend during phase 1)
insert into public.currencies values
  ('GHS','Ghanaian cedi','GH₵',2),('USD','US dollar','$',2),('EUR','Euro','€',2),('GBP','Pound sterling','£',2),
  ('NGN','Nigerian naira','₦',2),('XOF','West African CFA franc','CFA',0);
insert into public.institutions (code, name, country, kind) values
  ('mtn_momo','MTN MoMo','GH','mobile_money'),('telecel_cash','Telecel Cash','GH','mobile_money'),('at_money','AT Money','GH','mobile_money'),
  ('gcb','GCB Bank','GH','bank'),('ecobank_gh','Ecobank Ghana','GH','bank'),('absa_gh','Absa Bank Ghana','GH','bank'),
  ('stanbic_gh','Stanbic Bank Ghana','GH','bank'),('fidelity_gh','Fidelity Bank Ghana','GH','bank'),('calbank','CalBank','GH','bank');
insert into public.category_templates (code, parent_code, kind, name, icon, sort_order) values
  ('salary',null,'income','Salary','briefcase',1),('business',null,'income','Business','store',2),
  ('gifts_in',null,'income','Gifts and support','gift',3),('interest_in',null,'income','Interest','percent',4),('other_in',null,'income','Other income','circle',9),
  ('food',null,'expense','Food','utensils',1),('groceries','food','expense','Groceries','shopping-basket',1),('eating_out','food','expense','Eating out','utensils',2),
  ('transport',null,'expense','Transport','bus',2),('trotro','transport','expense','Trotro and taxi','bus',1),('fuel','transport','expense','Fuel','fuel',2),
  ('housing',null,'expense','Housing','house',3),('rent','housing','expense','Rent','house',1),('electricity','housing','expense','Electricity','zap',2),('water','housing','expense','Water','droplet',3),
  ('airtime',null,'expense','Airtime and data','smartphone',4),('health',null,'expense','Health','heart-pulse',5),('education',null,'expense','Education','book-open',6),
  ('family',null,'expense','Family support','users',7),('giving',null,'expense','Church and giving','hand-heart',8),
  ('fees',null,'expense','Fees and charges','receipt',9),('debt_interest','fees','expense','Loan interest','percent',1),('other_out',null,'expense','Other','circle',99);
