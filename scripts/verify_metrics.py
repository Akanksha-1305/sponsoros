"""Independent pandas re-computation of the headline numbers. Compare with the app (Data as of = 11 Apr 2025)."""
import pandas as pd, warnings, pathlib
warnings.filterwarnings("ignore")
x = pd.read_excel(pathlib.Path(__file__).resolve().parent.parent/"data/Sponsor_Dataset.xlsx", sheet_name=None)
cut = pd.Timestamp("2025-04-11 23:59:59")
inter = x["Sponsor interactions"].drop_duplicates("interaction_id"); inter = inter[inter.occurred_at <= cut]
q = x["Brand qualification"].drop_duplicates("history_id"); q = q[q.effective_at <= cut].sort_values("effective_at").groupby("brand_id").tail(1)
oh = x["Opportunity history"].drop_duplicates("history_id"); oh = oh[oh.effective_at <= cut]
latest = oh.sort_values("effective_at").groupby("opportunity_id").tail(1).merge(x["Partner opportunities"][["opportunity_id","support_type","originating_campaign_name"]])
conf = latest[latest.stage == "partner_confirmed"]
conv = inter[(inter.outcome == "positive") | inter.event_type.isin(["meeting_held","introduction_received","web_inbound"])]
print("interaction rows raw / distinct:", len(x["Sponsor interactions"]), x["Sponsor interactions"].interaction_id.nunique())
print("brands touched:", inter.brand_id.nunique(), "| real conversation:", conv.brand_id.nunique())
print("qualified brands:", (q.qualification_status == "qualified").sum())
print("opportunities:", latest.opportunity_id.nunique(), "| reached proposal:", oh[oh.stage.isin(["proposal_sent","negotiating","partner_confirmed"])].opportunity_id.nunique())
print("confirmed:", len(conf), "value:", conf.confirmed_value_inr.sum())
print(conf.groupby("support_type").confirmed_value_inr.agg(["count","sum"]))
print(latest.groupby("originating_campaign_name").apply(lambda d: pd.Series({"opps": len(d), "confirmed": (d.stage=="partner_confirmed").sum(), "value": d.confirmed_value_inr.sum()})))
