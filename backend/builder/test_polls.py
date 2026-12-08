"""A course poll: one ballot per student number, only totals for everyone else.

The poll's page is a static file in the web root, outside the app, and it
posts here. A number that has voted is refused until the page has asked the
person and sends the ballot again with replace set. Names and numbers reach
the owner through Django's admin; the public answer is counts.
"""
import datetime

import pytest
from django.conf import settings
from django.contrib.auth.models import User
from django.test import Client
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from .models import PollBallot
from .throttles import ScopedIPRateThrottle

pytestmark = pytest.mark.django_db

BALLOT = '/api/public/polls/fiyu-islik/ballot/'
SUMMARY = '/api/public/polls/fiyu-islik/summary/'
TOTALS = {'voters', 'yes', 'maybe', 'no'}


def marks(**picks):
    """24 choices, unset but for the ones named: marks(c1=[1, 3]) is "yes, C4" on candidate 1."""
    out = [[0, None] for _ in range(24)]
    for name, pair in picks.items():
        out[int(name[1:]) - 1] = pair
    return out


def body(number='210316001', first='Ayşe', last='Yılmaz', choices=None, **extra):
    return {
        'first_name': first, 'last_name': last, 'student_number': number,
        'choices': marks(c1=[1, 3]) if choices is None else choices, **extra,
    }


def vote(payload, client=None, ip='192.0.2.30'):
    return (client or APIClient()).post(BALLOT, payload, format='json', REMOTE_ADDR=ip)


def ballot(number, choices, poll='fiyu-islik', first='Can', last='Demir'):
    return PollBallot.objects.create(
        poll=poll, student_number=number, first_name=first, last_name=last, choices=choices,
    )


class TestABallot:
    def test_is_saved_with_tidy_names_and_a_bare_number(self):
        res = vote(body(
            number=' 2103 160 01 ', first='  Ayşe   Nur ', last=' Yılmaz ',
            choices=marks(c1=[1, 3], c2=[2, 0], c3=[3, None], c4=[3, 7]),
        ))

        assert res.status_code == 201
        assert res['Cache-Control'] == 'no-store'
        assert (res.data['saved'], res.data['replaced']) == (True, False)
        row = PollBallot.objects.get()
        assert (row.poll, row.student_number, row.first_name, row.last_name) == (
            'fiyu-islik', '210316001', 'Ayşe Nur', 'Yılmaz',
        )
        # A "no" keeps no command, whatever the page sent with it.
        assert row.choices == [[1, 3], [2, 0], [3, None], [3, None]] + [[0, None]] * 20

    def test_is_answered_with_totals_and_nothing_about_the_person(self):
        res = vote(body(choices=marks(c1=[1, 3], c2=[2, 0], c3=[3, None])))

        assert set(res.data) == {'saved', 'replaced', 'summary'}
        assert set(res.data['summary']) == TOTALS
        assert res.data['summary']['voters'] == 1
        assert res.data['summary']['yes'][0] == [0, 0, 0, 1, 0, 0, 0, 0, 0, 0]
        assert res.data['summary']['maybe'][1] == [1, 0, 0, 0, 0, 0, 0, 0, 0, 0]
        assert res.data['summary']['no'][:4] == [0, 0, 1, 0]
        assert '210316001' not in res.content.decode()


class TestTheSameNumberAgain:
    def test_is_refused_and_the_first_ballot_stays(self):
        assert vote(body()).status_code == 201

        res = vote(body(number='2103 16001', first='Mehmet', choices=marks(c2=[1, 0])))

        assert res.status_code == 409
        assert res.data['code'] == 'ballot_exists'
        row = PollBallot.objects.get()
        assert (row.first_name, row.choices) == ('Ayşe', [[1, 3]] + [[0, None]] * 23)

    def test_replaces_the_first_ballot_once_the_person_agrees(self):
        assert vote(body()).status_code == 201
        first = PollBallot.objects.get()

        res = vote(body(first='Ayşe Nur', choices=marks(c2=[1, 0]), replace=True))

        assert res.status_code == 200
        assert (res.data['saved'], res.data['replaced']) == (True, True)
        assert res.data['summary']['voters'] == 1
        row = PollBallot.objects.get()
        assert (row.pk, row.created_at) == (first.pk, first.created_at)
        assert (row.first_name, row.choices) == ('Ayşe Nur', [[0, None], [1, 0]] + [[0, None]] * 22)

    def test_replace_on_a_new_number_just_saves_it(self):
        res = vote(body(replace=True))

        assert res.status_code == 201
        assert res.data['replaced'] is False
        assert PollBallot.objects.count() == 1

    def test_a_number_saved_by_a_parallel_request_is_still_refused(self, monkeypatch):
        # The other request committed between this one's read and its write:
        # the read saw nothing, the unique constraint catches the write.
        ballot('210316001', marks(c5=[1, 1]), first='Önce')
        monkeypatch.setattr(PollBallot.objects, 'select_for_update', PollBallot.objects.none)

        res = vote(body())

        assert res.status_code == 409
        assert res.data['code'] == 'ballot_exists'
        assert list(PollBallot.objects.values_list('first_name', flat=True)) == ['Önce']


@pytest.mark.parametrize('payload, field, message', [
    (body(choices=marks()[:23]), 'choices', 'A ballot has 24 choices.'),
    (body(choices=marks(c1=[1, 0]) + [[0, None]]), 'choices', 'A ballot has 24 choices.'),
    (body(choices=marks()), 'choices', 'The ballot is empty.'),
    (body(choices=marks(c1=[4, 0])), 'choices', 'A vote is 0, 1, 2 or 3.'),
    (body(choices=marks(c1=[None, 0])), 'choices', 'A vote is 0, 1, 2 or 3.'),
    (body(choices=marks(c1=[1, None])), 'choices', 'A yes or maybe names a command.'),
    (body(choices=marks(c1=[2, 10])), 'choices', 'A yes or maybe names a command.'),
    (body(choices=marks(c1=[1, -1])), 'choices', 'A yes or maybe names a command.'),
    (body(choices=marks(c1=[1, 2, 3])), 'choices', None),
    (body(choices='yes'), 'choices', None),
    (body(number='12345'), 'student_number', 'A student number is 6 to 12 digits.'),
    (body(number='1234567890123'), 'student_number', 'A student number is 6 to 12 digits.'),
    (body(number='21031600a1'), 'student_number', 'A student number is 6 to 12 digits.'),
    (body(number='２１０３１６００１'), 'student_number', 'A student number is 6 to 12 digits.'),
    (body(first='   '), 'first_name', 'This field may not be blank.'),
    (body(last='x' * 61), 'last_name', 'Ensure this field has no more than 60 characters.'),
    ({k: v for k, v in body().items() if k != 'first_name'}, 'first_name', 'This field is required.'),
])
def test_a_bad_ballot_is_refused_and_writes_nothing(payload, field, message):
    res = vote(payload)

    assert res.status_code == 400
    assert res.data['code'] == 'validation_error'
    if message is None:
        assert field in res.data
    else:
        assert res.data[field] == [message]
    assert PollBallot.objects.count() == 0


def test_an_unknown_poll_is_not_found():
    res = APIClient().post('/api/public/polls/baska-anket/ballot/', body(), format='json')

    assert res.status_code == 404
    assert res.data['code'] == 'poll_not_found'
    assert APIClient().get('/api/public/polls/baska-anket/summary/').status_code == 404
    assert PollBallot.objects.count() == 0


class TestTheTotals:
    def test_start_at_zero(self):
        res = APIClient().get(SUMMARY)

        assert res.status_code == 200
        assert res['Cache-Control'] == 'no-store'
        assert res.data == {
            'voters': 0, 'yes': [[0] * 10] * 24, 'maybe': [[0] * 10] * 24, 'no': [0] * 24,
        }

    def test_count_every_ballot_of_this_poll_and_no_other(self):
        ballot('210316001', marks(c1=[1, 3], c2=[2, 3], c3=[3, None]))
        ballot('210316002', marks(c1=[1, 3], c2=[1, 0], c24=[2, 9]))
        ballot('210316003', marks(c1=[1, 1], c3=[3, None]))
        ballot('210316001', marks(c1=[1, 3]), poll='eski-anket')

        res = APIClient().get(SUMMARY)

        assert set(res.data) == TOTALS
        assert res.data['voters'] == 3
        assert res.data['yes'][0] == [0, 1, 0, 2, 0, 0, 0, 0, 0, 0]
        assert res.data['yes'][1] == [1, 0, 0, 0, 0, 0, 0, 0, 0, 0]
        assert res.data['yes'][2:] == [[0] * 10] * 22
        assert res.data['maybe'][1] == [0, 0, 0, 1, 0, 0, 0, 0, 0, 0]
        assert res.data['maybe'][23] == [0, 0, 0, 0, 0, 0, 0, 0, 0, 1]
        assert res.data['no'] == [0, 0, 2] + [0] * 21
        assert '21031600' not in res.content.decode()
        assert 'Demir' not in res.content.decode()


class TestWhoAsks:
    @pytest.mark.parametrize('staff', [False, True])
    def test_a_signed_in_caller_gets_the_same_totals_and_no_rows(self, staff):
        ballot('210316001', marks(c1=[1, 3]))
        user = User.objects.create_user('merakli', is_staff=staff, is_superuser=staff)
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f'Token {Token.objects.create(user=user).key}')

        res = client.get(SUMMARY)

        assert res.status_code == 200
        assert set(res.data) == TOTALS
        assert res.data == APIClient().get(SUMMARY).data

    def test_a_stale_token_stops_neither_the_totals_nor_a_vote(self):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION='Token 0000000000000000000000000000000000000000')

        assert client.get(SUMMARY).status_code == 200
        assert vote(body(), client=client).status_code == 201


def test_one_address_has_a_ballot_budget(monkeypatch):
    monkeypatch.setattr(ScopedIPRateThrottle, 'THROTTLE_RATES', {
        **ScopedIPRateThrottle.THROTTLE_RATES, 'poll': '2/min',
    })
    assert vote(body(number='210316001')).status_code == 201
    assert vote(body(number='210316002')).status_code == 201

    res = vote(body(number='210316003'))

    assert res.status_code == 429
    assert res.data['code'] == 'throttled'
    assert vote(body(number='210316003'), ip='192.0.2.31').status_code == 201
    assert sorted(PollBallot.objects.values_list('student_number', flat=True)) == [
        '210316001', '210316002', '210316003',
    ]


class TestTheOwnersList:
    URL = f'/{settings.ADMIN_PATH}builder/pollballot/'

    @pytest.fixture
    def rows(self):
        first = ballot('210316002', marks(c1=[1, 3], c2=[3, None]), first='Ayşe Nur', last='Yılmaz')
        second = ballot('210316001', marks(c2=[2, 0]))
        stamp = datetime.datetime(2026, 12, 8, 10, 30, tzinfo=datetime.timezone.utc)
        PollBallot.objects.update(created_at=stamp, updated_at=stamp)
        return {'action': 'export_csv', 'index': 0, '_selected_action': [first.pk, second.pk]}

    def test_the_owner_downloads_the_ballots_as_csv(self, rows):
        web = Client()
        web.force_login(User.objects.create_superuser('sahip', 'sahip@example.com', 'x'))

        res = web.post(self.URL, rows)

        assert res.status_code == 200
        assert res['Content-Type'] == 'text/csv; charset=utf-8'
        text = res.content.decode('utf-8')
        assert text.startswith('﻿')
        assert text[1:].splitlines() == [
            'poll,student_number,first_name,last_name,created_at,updated_at,'
            'c01,c02,c03,c04,c05,c06,c07,c08,c09,c10,c11,c12,'
            'c13,c14,c15,c16,c17,c18,c19,c20,c21,c22,c23,c24',
            'fiyu-islik,210316001,Can,Demir,2026-12-08T10:30:00+00:00,2026-12-08T10:30:00+00:00,'
            ',maybe C1' + ',' * 22,
            'fiyu-islik,210316002,Ayşe Nur,Yılmaz,2026-12-08T10:30:00+00:00,2026-12-08T10:30:00+00:00,'
            'yes C4,no' + ',' * 22,
        ]

    def test_nobody_else_reaches_the_list(self, rows):
        member = Client()
        member.force_login(User.objects.create_user('uye', password='x'))

        for web in (Client(), member):
            res = web.post(self.URL, rows)

            assert res.status_code == 302
            assert 'login' in res['Location']
            assert 'Yılmaz' not in res.content.decode()
