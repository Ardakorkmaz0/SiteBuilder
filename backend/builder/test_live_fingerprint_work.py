from unittest.mock import patch

import pytest

from django.contrib.auth.models import User
from rest_framework.test import APIClient

from . import live_pages
from .models import Site
from .validators import validate_and_clean_schema


def test_persisted_fingerprints_are_byte_compatible():
    home = {'id': 'home', 'html': '<p>Çalışma</p>', 'components': []}
    second = {'id': 'second', 'html': '<p>Second</p>', 'components': []}
    schema = {'theme': {'primaryColor': '#123456'}, 'pages': [home, second]}
    assert live_pages.page_fingerprint(schema, '<p>Çalışma</p>', home) == (
        'b602d98b6f02d7bb828cf6dc84c3023d2e76b75d53bab6a0e192aa6299f7dd2e'
    )
    assert live_pages.page_fingerprint(schema, '<p>Çalışma</p>', second) == (
        '426c80b3d5426396f444e0be1d277648af14f82449f433c995a67646b5132e48'
    )
    assert live_pages.page_fingerprint(schema, '<button data-pwb-theme-toggle>Theme</button>', second) == (
        '21eaab8debf9e11795c0ea17b727c8a60fb648f2038c5ee2e1bee6ffd4e7b255'
    )
    nested = {**second, 'components': [{'type': 'container', 'children': [{'type': 'themeToggle'}]}]}
    assert live_pages.page_fingerprint({**schema, 'pages': [home, nested]}, '<p>Çalışma</p>', home) == (
        '0c408252697d038f17af25e0738547fe46ea0997df502d666ed3b21111edb560'
    )


@pytest.fixture
def project(db):
    owner = User.objects.create_user('fingerprint-owner')
    api = APIClient()
    api.force_authenticate(owner)
    schema = validate_and_clean_schema({'pages': [
        {'id': 'home', 'name': 'Home', 'mode': 'html', 'html': '<h1>Home</h1>'},
        {'id': 'second', 'name': 'Second', 'mode': 'html', 'html': '<h1>Second</h1>'},
    ]})
    site = Site.objects.create(owner=owner, title='Fingerprint', schema=schema, html='<h1>Home</h1>')
    return api, site


def publish(api, site):
    return api.patch(f'/api/sites/{site.pk}/', {
        'published': True,
        'published_pages': [
            {'pageId': 'home', 'path': '', 'title': 'Home', 'html': '<h1>Home</h1>'},
            {'pageId': 'second', 'path': 'second', 'title': 'Second', 'html': '<h1>Second</h1>'},
        ],
    }, format='json')


def assert_calculated_once(action):
    with (
        patch.object(live_pages, 'page_fingerprint', wraps=live_pages.page_fingerprint) as fingerprint,
        patch.object(live_pages, '_site_has_theme_switch', wraps=live_pages._site_has_theme_switch) as find_switch,
    ):
        response = action()
    assert response.status_code == 200
    assert response.data['page_live'] == {'home': 'live', 'second': 'live'}
    assert response.data['live_differs'] is False
    assert sorted(call.args[2]['id'] for call in fingerprint.call_args_list) == ['home', 'second']
    assert find_switch.call_count == 1


def test_read_calculates_one_fingerprint_per_page(project):
    api, site = project
    assert publish(api, site).status_code == 200
    assert_calculated_once(lambda: api.get(f'/api/sites/{site.pk}/'))


def test_publish_reuses_the_draft_fingerprints_in_its_response(project):
    api, site = project
    assert_calculated_once(lambda: publish(api, site))
    site.refresh_from_db()
    assert site.live_html == '<h1>Home</h1>'
    assert list(site.published_pages.values_list('page_id', flat=True)) == ['home', 'second']


def test_single_page_publish_reuses_the_draft_fingerprint(project):
    api, site = project
    assert publish(api, site).status_code == 200
    original = site.published_pages.get(page_id='second').fingerprint
    assert_calculated_once(lambda: api.post(f'/api/sites/{site.pk}/page-live/', {
        'page': {'pageId': 'second', 'path': 'second', 'title': 'Second', 'html': '<h1>Second</h1>'},
    }, format='json'))
    assert site.published_pages.get(page_id='second').fingerprint == original
