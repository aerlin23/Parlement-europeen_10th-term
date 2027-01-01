import io
import unittest
import xml.etree.ElementTree as ET
from unittest import mock
from urllib.error import HTTPError
import scripts.monthly_sync as sync
from scripts.monthly_sync import read_official, read_open_data

def sample_xml(count=700, group="Renew Europe Group"):
    root=ET.Element("meps")
    for i in range(count):
        item=ET.SubElement(root,"mep")
        ET.SubElement(item,"id").text=str(100000+i)
        ET.SubElement(item,"fullName").text=f"Example Member {i}"
        ET.SubElement(item,"country").text="BE"
        ET.SubElement(item,"politicalGroup").text=group
    return root

def sample_open_data(count=700, group="Renew", country="BE"):
    return {"data":[{"identifier":str(100000+i),"label":f"Example MEMBER{i}","api:country-of-representation":country,"api:political-group":group} for i in range(count)]}

class MonthlySyncContract(unittest.TestCase):
    def test_open_data_backup_is_recognized(self):
        parsed=read_open_data(sample_open_data(country="EL"))
        self.assertEqual(len(parsed),700)
        self.assertEqual(parsed[0],{"id":"100000","name":"Example MEMBER0","country":"Greece","group":"Renew"})

    def test_open_data_unknown_group_fails_closed(self):
        with self.assertRaises(ValueError):
            read_open_data(sample_open_data(group="Renew Europe Group"))
        with self.assertRaises(ValueError):
            read_open_data(sample_open_data(count=50))

    def test_empty_xml_falls_back_to_open_data(self):
        backup=read_open_data(sample_open_data())
        with mock.patch.object(sync,"fetch_xml",side_effect=RuntimeError("empty")),mock.patch.object(sync,"fetch_open_data",return_value=backup):
            rows,source=sync.load_official()
        self.assertEqual(source,sync.OPEN_DATA)
        self.assertEqual(len(rows),700)

    def http_error(self,code):
        return HTTPError("https://example.invalid",code,"error",{},None)
    def test_open_data_outage_is_retried(self):
        answers=[self.http_error(503),io.BytesIO(b'{"data": []}')]
        with mock.patch.object(sync,"urlopen",side_effect=answers),mock.patch.object(sync.time,"sleep") as sleep:
            self.assertEqual(sync.read_json("request"),{"data":[]})
        sleep.assert_called_once_with(20)
    def test_lasting_outage_is_told_apart_from_a_changed_source(self):
        with mock.patch.object(sync.time,"sleep"):
            with mock.patch.object(sync,"urlopen",side_effect=self.http_error(503)):
                with self.assertRaises(sync.SourceUnavailable):
                    sync.fetch_open_data()
            with mock.patch.object(sync,"urlopen",side_effect=self.http_error(404)):
                with self.assertRaises(HTTPError):
                    sync.fetch_open_data()
    def test_official_fixture_is_recognized(self):
        parsed=read_official(sample_xml())
        self.assertEqual(len(parsed),700)
        self.assertEqual(parsed[0]["country"],"Belgium")
        self.assertEqual(parsed[0]["group"],"Renew")

    def test_source_schema_change_fails_closed(self):
        root=sample_xml()
        for member in root:
            member.find("politicalGroup").tag="unexpectedGroupTag"
        with self.assertRaises(ValueError):
            read_official(root)

    def test_short_lists_are_rejected(self):
        with self.assertRaises(ValueError):
            read_official(sample_xml(20))

    def test_duplicate_ids_are_rejected(self):
        root=sample_xml()
        root[1].find("id").text=root[0].find("id").text
        with self.assertRaises(ValueError):
            read_official(root)

def record(mid,*seats):
    return {"identifier":mid,"hasMembership":[{"organization":"org/"+org,"role":"def/ep-roles/"+role,
        "membershipClassification":"def/ep-entities/COMMITTEE_PARLIAMENTARY_STANDING",
        "memberDuring":dict(zip(("startDate","endDate"),period))} for org,role,*period in seats]}

class CommitteeSync(unittest.TestCase):
    TODAY="2026-12-22"

    def read(self,*records):
        return sync.read_committees(records,{"1":"ENVI","2":"AGRI","9":"XXXX"},{"ENVI","AGRI"},self.TODAY)

    def test_only_current_seats_are_kept(self):
        seats=self.read(record("5",("1","MEMBER","2026-12-16"),("1","CHAIR","2026-12-16"),
                               ("2","MEMBER","2024-07-19","2026-12-15"),("2","MEMBER","2027-01-01")))
        self.assertEqual(seats,{"5":{"ENVI":{"MEMBER","CHAIR"}}})

    def test_unknown_committee_fails_closed(self):
        with self.assertRaises(ValueError):
            self.read(record("5",("9","MEMBER","2026-01-01")))

    def test_apply_updates_and_keeps_order(self):
        m={"name":"A","committees":[{"code":c,"status":s,"position":s} for c,s in (("PECH","MEMBER"),("ENVI","SUBSTITUTE"))]}
        change=sync.apply_committees(m,{"AGRI":{"MEMBER_SUBSTITUTE"},"ENVI":{"MEMBER"}},self.TODAY)
        self.assertEqual([(c["code"],c["status"]) for c in m["committees"]],[("ENVI","MEMBER"),("AGRI","SUBSTITUTE")])
        self.assertEqual(change["from"],{"PECH":"MEMBER","ENVI":"SUBSTITUTE"})
        self.assertIsNone(sync.apply_committees(m,{"AGRI":{"MEMBER_SUBSTITUTE"},"ENVI":{"MEMBER"}},self.TODAY))

    def test_coordinators_are_reported_not_changed(self):
        members=[{"id":"1","name":"A","group":"ESN"},{"id":"2","name":"B","group":"PPE"},{"id":"3","name":"C","group":"PPE"}]
        entries=[{"id":i,"committee":"ENVI","group":"PPE"} for i in ("1","2","3","4")]
        notes=sync.review_coordinators(entries,members,{"1":{"ENVI":{"MEMBER"}},"2":{},"3":{"ENVI":{"MEMBER"}}})
        self.assertEqual(len(notes),3)

    def test_bureau_differences_are_reported(self):
        members=[{"id":"1","name":"A","parliamentaryFunctions":[{"type":"COMMITTEE_CHAIR","committee":"ENVI"}]}]
        self.assertEqual(sync.review_bureau(members,{"1":{"ENVI":{"CHAIR","MEMBER"}}}),[])
        self.assertEqual(len(sync.review_bureau(members,{"1":{"ENVI":{"CHAIR_VICE","MEMBER"}}})),2)

if __name__=="__main__":
    unittest.main()
