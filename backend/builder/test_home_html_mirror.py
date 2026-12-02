import pytest

from django.contrib.auth.models import User
from rest_framework.test import APIClient

from .models import Site, SiteVersion
from .validators import validate_and_clean_schema


def page(page_id, html='', mode='html'):
    return {'id': page_id, 'name': page_id, 'mode': mode, 'html': html, 'components': []}


@pytest.fixture
def project(db):
    owner = User.objects.create_user('mirror-owner')
    site = Site.objects.create(
        owner=owner, title='Mirror',
        schema=validate_and_clean_schema({'pages': [page('home', '<h1>Original</h1>'), page('second', '<h1>Second</h1>')]}),
        html='<h1>Original</h1>',
    )
    api = APIClient()
    api.force_authenticate(owner)
    return api, site


def test_full_schema_mirrors_the_new_home_and_a_client_that_asks_gets_it_once(project):
    api, site = project
    url = f'/api/sites/{site.pk}/'
    saved = api.put(url, {'title': 'Mirror', 'schema': {'pages': [
        page('second', '<h1>New home</h1>'), page('home', '<h1>Past home</h1>'),
    ]}}, format='json')
    assert saved.status_code == 200
    site.refresh_from_db()
    assert site.html == '<h1>New home</h1>'
    assert site.schema['pages'][0]['id'] == 'second'
    assert site.revision == 1
    fetched = api.get(url, {'home_html': 'once'})
    assert fetched.data['schema']['pages'][0]['html'] == '<h1>New home</h1>'
    assert 'html' not in fetched.data


def test_an_app_opened_before_still_gets_the_home_document_where_it_reads_it(project):
    api, site = project
    fetched = api.get(f'/api/sites/{site.pk}/')
    assert fetched.data['html'] == '<h1>Original</h1>'
    assert fetched.data['schema']['pages'][0]['html'] == '<h1>Original</h1>'


def test_delta_can_change_home_and_switch_it_to_canvas(project):
    api, site = project
    url = f'/api/sites/{site.pk}/'
    saved = api.patch(url, {'base_revision': 0, 'schema_patch': {'pages': [
        {'op': 'patch', 'id': 'second', 'html': '<h2>Delta home</h2>'},
        {'op': 'keep', 'id': 'home'},
    ]}}, format='json')
    assert saved.status_code == 200
    site.refresh_from_db()
    assert site.html == '<h2>Delta home</h2>'
    assert site.schema['pages'][1]['html'] == '<h1>Original</h1>'
    saved = api.patch(url, {'base_revision': 1, 'schema_patch': {'pages': [
        {'op': 'patch', 'id': 'second', 'meta': {'mode': 'empty'}, 'html': ''},
        {'op': 'keep', 'id': 'home'},
    ]}}, format='json')
    assert saved.status_code == 200
    site.refresh_from_db()
    assert site.html == ''
    assert site.schema['pages'][0]['mode'] == 'empty'
    assert site.schema['pages'][1]['html'] == '<h1>Original</h1>'
    assert site.revision == 2


def test_legacy_document_remains_available_and_explicit_html_wins(project):
    api, site = project
    url = f'/api/sites/{site.pk}/'
    Site.objects.filter(pk=site.pk).update(
        schema={'pages': [{'id': 'old', 'name': 'Old', 'components': []}]},
        html='<p>Only in the old field</p>',
    )
    fetched = api.get(url, {'home_html': 'once'})
    assert fetched.data['html'] == '<p>Only in the old field</p>'
    assert 'html' not in fetched.data['schema']['pages'][0]
    no_content_edit = api.patch(url, {'title': 'Renamed'}, format='json')
    assert no_content_edit.status_code == 200
    site.refresh_from_db()
    assert site.html == '<p>Only in the old field</p>'
    saved = api.patch(url, {'schema': {'pages': [page('old', '<p>In the page</p>')]},
                            'html': '<p>Explicit legacy value</p>'}, format='json')
    assert saved.status_code == 200
    site.refresh_from_db()
    assert site.html == '<p>Explicit legacy value</p>'
    assert site.schema['pages'][0]['html'] == '<p>In the page</p>'
    assert api.get(url, {'home_html': 'once'}).data['html'] == '<p>Explicit legacy value</p>'


def test_new_site_can_derive_the_mirror_on_create(project):
    api, _ = project
    response = api.post('/api/sites/', {'title': 'New mirror', 'schema': {
        'pages': [page('home', '<p>Created in the page</p>')],
    }}, format='json')
    assert response.status_code == 201
    assert Site.objects.get(pk=response.data['id']).html == '<p>Created in the page</p>'


def test_mirror_survives_restore_and_copy_live_without_changing_fingerprints(project):
    api, site = project
    url = f'/api/sites/{site.pk}/'
    published = api.patch(url, {'published': True, 'published_pages': [
        {'pageId': 'home', 'path': '', 'title': 'Home', 'html': '<h1>Original</h1>'},
        {'pageId': 'second', 'path': 'second', 'title': 'Second', 'html': '<h1>Second</h1>'},
    ]}, format='json')
    assert published.status_code == 200
    version = SiteVersion.objects.get(site=site, source='publish')
    original_hash = site.published_pages.get(page_id='home').fingerprint

    def change():
        response = api.patch(url, {'schema': {'pages': [
            page('home', '<h1>New draft</h1>'), page('second', '<h1>Second</h1>'),
        ]}}, format='json')
        assert response.status_code == 200
        assert response.data['page_live'] == {'home': 'older', 'second': 'live'}
        site.refresh_from_db()
        assert site.html == '<h1>New draft</h1>'
        assert site.live_html == '<h1>Original</h1>'
        assert site.published_pages.get(page_id='home').fingerprint == original_hash

    change()
    restored = api.post(f'{url}versions/{version.pk}/restore/')
    assert restored.status_code == 200
    site.refresh_from_db()
    assert site.html == '<h1>Original</h1>'
    assert site.schema['pages'][0]['html'] == '<h1>Original</h1>'
    assert restored.data['page_live'] == {'home': 'live', 'second': 'live'}
    change()
    copied = api.post(f'{url}live-to-draft/')
    assert copied.status_code == 200
    site.refresh_from_db()
    assert site.html == '<h1>Original</h1>'
    assert site.schema['pages'][0]['html'] == '<h1>Original</h1>'
    assert copied.data['page_live'] == {'home': 'live', 'second': 'live'}
    assert site.published_pages.get(page_id='home').fingerprint == original_hash


def test_forbidden_schema_updates_leave_both_copies_unchanged(project):
    _, site = project
    outsider = User.objects.create_user('mirror-outsider')
    api = APIClient()
    body = {'schema': {'pages': [page('home', '<p>Unauthorized</p>')]}}
    assert api.patch(f'/api/sites/{site.pk}/', body, format='json').status_code in (401, 403)
    api.force_authenticate(outsider)
    assert api.patch(f'/api/sites/{site.pk}/', body, format='json').status_code == 404
    site.refresh_from_db()
    assert site.html == '<h1>Original</h1>'
    assert site.schema['pages'][0]['html'] == '<h1>Original</h1>'
    assert site.revision == 0
