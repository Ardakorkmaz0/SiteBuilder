import re

import pytest

from django.contrib.auth.models import User
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from .models import LiveSnapshot, Site, SitePublication, SiteVersion
from .validators import validate_and_clean_schema


def schema(text):
    return validate_and_clean_schema({'pages': [
        {'id': 'home', 'name': 'Home', 'mode': 'html', 'html': f'<h1>{text}</h1>'},
        {'id': 'second', 'name': 'Second', 'mode': 'html', 'html': '<h1>Second</h1>'},
    ]})


def rendered(text):
    return [
        {'pageId': 'home', 'path': '', 'title': 'Home', 'html': f'<h1>{text}</h1>'},
        {'pageId': 'second', 'path': 'second', 'title': 'Second', 'html': '<h1>Second</h1>'},
    ]


@pytest.fixture
def owned_site(db):
    owner = User.objects.create_user('columns-owner')
    api = APIClient()
    api.force_authenticate(owner)
    site = Site.objects.create(owner=owner, title='Column check', schema=schema('Draft'), html='<h1>Draft</h1>')
    return api, site


def written_columns(queries):
    updates = [q['sql'] for q in queries if q['sql'].startswith('UPDATE "builder_site" SET')]
    return [set(re.findall(r'"([^"]+)"\s*=', sql.split(' WHERE ', 1)[0])) for sql in updates]


def test_title_only_does_not_touch_draft_or_live_content_columns(owned_site):
    api, site = owned_site
    url = f'/api/sites/{site.pk}/'
    assert api.patch(url, {'published': True, 'published_pages': rendered('Draft')}, format='json').status_code == 200
    site.refresh_from_db()
    previous_score = site.hot_score
    saved_at = site.updated_at
    with CaptureQueriesContext(connection) as queries:
        response = api.patch(url, {'title': 'A different title', 'base_revision': 1}, format='json')
    assert response.status_code == 200
    assert written_columns(queries) == [{'title', 'revision', 'updated_at'}]
    assert not any('SELECT COUNT(' in q['sql'] and 'favorited_by' in q['sql'] for q in queries)
    site.refresh_from_db()
    assert site.title == 'A different title'
    assert site.updated_at > saved_at
    assert site.revision == 2
    assert site.slug == 'column-check'
    assert site.hot_score == previous_score
    assert site.schema['pages'][0]['html'] == '<h1>Draft</h1>'
    assert site.html == '<h1>Draft</h1>'
    assert site.live_schema['pages'][0]['html'] == '<h1>Draft</h1>'
    assert site.live_html == '<h1>Draft</h1>'


def test_identical_title_advances_revision_without_rewriting_title(owned_site):
    api, site = owned_site
    with CaptureQueriesContext(connection) as queries:
        response = api.patch(f'/api/sites/{site.pk}/', {'title': 'Column check'}, format='json')
    assert response.status_code == 200
    assert written_columns(queries) == [{'revision', 'updated_at'}]
    site.refresh_from_db()
    assert site.revision == 1
    assert site.title == 'Column check'


def test_publishing_version_and_hiding_then_unpublishing_preserve_fields(owned_site):
    api, site = owned_site
    url = f'/api/sites/{site.pk}/'
    original = api.patch(url, {'published': True, 'published_pages': rendered('Draft')}, format='json')
    assert original.status_code == 200
    site.refresh_from_db()
    assert site.published and site.last_published_at and site.live_at
    assert site.live_html == '<h1>Draft</h1>'
    assert list(site.published_pages.values_list('page_id', flat=True)) == ['home', 'second']
    assert SitePublication.objects.filter(site_pk=site.pk).count() == 1
    old = SiteVersion.objects.get(site=site, source='publish')

    assert api.patch(url, {'schema': schema('New draft'), 'base_revision': 1}, format='json').status_code == 200
    released = api.patch(url, {'published': True, 'published_pages': rendered('Draft'),
                               'live_from_version': old.pk, 'base_revision': 2}, format='json')
    assert released.status_code == 200
    site.refresh_from_db()
    assert site.revision == 3
    assert site.schema['pages'][0]['html'] == '<h1>New draft</h1>'
    assert site.html == '<h1>New draft</h1>'
    assert site.live_schema['pages'][0]['html'] == '<h1>Draft</h1>'
    assert site.live_html == '<h1>Draft</h1>'
    assert SitePublication.objects.filter(site_pk=site.pk).count() == 1

    hidden = api.post(url + 'page-visibility/', {'page_id': 'second', 'hidden': True, 'base_revision': 3}, format='json')
    assert hidden.status_code == 200
    site.refresh_from_db()
    assert site.private_pages == ['second']
    assert site.revision == 4
    assert list(site.published_pages.values_list('page_id', flat=True)) == ['home']

    assert api.patch(url, {'published': False, 'base_revision': 4}, format='json').status_code == 200
    site.refresh_from_db()
    assert site.published is False
    assert site.revision == 5
    assert site.live_schema is None
    assert site.live_html == ''
    assert site.live_at is None
    assert site.schema['pages'][0]['html'] == '<h1>New draft</h1>'
    assert site.private_pages == ['second']
    assert not site.published_pages.exists()
    assert not LiveSnapshot.objects.filter(site=site).exists()
    assert SitePublication.objects.filter(site_pk=site.pk).count() == 1
