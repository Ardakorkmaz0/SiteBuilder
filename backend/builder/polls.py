"""Unlisted course polls: a static page in the web root sends ballots here.

A poll is declared in POLLS, not in the database. Its page ships by hand and
fixes the poll's shape: how many candidates, how many commands. Names and
student numbers are for the owner alone, listed in Django's admin. Everyone
else gets counts, never a row.
"""
import csv
import re

from django.db import IntegrityError, transaction
from django.http import HttpResponse
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .api_errors import error_response
from .models import PollBallot
from .throttles import ScopedIPRateThrottle

# slug -> (candidates, commands). The page's candidate order is the ballot's
# order, so a page that adds or reorders candidates needs a new slug.
POLLS = {
    'fiyu-islik': (24, 10),
}

NO_VOTE, YES, MAYBE, NO = 0, 1, 2, 3
VOTE_NAMES = {YES: 'yes', MAYBE: 'maybe', NO: 'no'}
STUDENT_NUMBER = re.compile(r'[0-9]{6,12}')


class BallotSerializer(serializers.Serializer):
    first_name = serializers.CharField(max_length=60)
    last_name = serializers.CharField(max_length=60)
    student_number = serializers.CharField(max_length=24)
    choices = serializers.ListField(
        child=serializers.ListField(
            child=serializers.IntegerField(allow_null=True), min_length=2, max_length=2,
        ),
        max_length=64,
    )
    replace = serializers.BooleanField(required=False, default=False)

    def _name(self, value):
        return ' '.join(value.split())

    def validate_first_name(self, value):
        return self._name(value)

    def validate_last_name(self, value):
        return self._name(value)

    def validate_student_number(self, value):
        digits = ''.join(value.split())
        if not STUDENT_NUMBER.fullmatch(digits):
            raise serializers.ValidationError('A student number is 6 to 12 digits.')
        return digits

    def validate_choices(self, value):
        candidates, commands = self.context['shape']
        if len(value) != candidates:
            raise serializers.ValidationError(f'A ballot has {candidates} choices.')
        cleaned = []
        for vote, command in value:
            if vote not in (NO_VOTE, YES, MAYBE, NO):
                raise serializers.ValidationError('A vote is 0, 1, 2 or 3.')
            if vote in (YES, MAYBE):
                if command is None or not 0 <= command < commands:
                    raise serializers.ValidationError('A yes or maybe names a command.')
                cleaned.append([vote, command])
            else:
                cleaned.append([vote, None])
        if all(vote == NO_VOTE for vote, _ in cleaned):
            raise serializers.ValidationError('The ballot is empty.')
        return cleaned


def poll_summary(slug):
    """Counts per candidate: yes and maybe split by command, no as one number."""
    candidates, commands = POLLS[slug]
    yes = [[0] * commands for _ in range(candidates)]
    maybe = [[0] * commands for _ in range(candidates)]
    no = [0] * candidates
    voters = 0
    for choices in PollBallot.objects.filter(poll=slug).values_list('choices', flat=True):
        voters += 1
        for i, (vote, command) in enumerate(choices[:candidates]):
            if vote == YES:
                yes[i][command] += 1
            elif vote == MAYBE:
                maybe[i][command] += 1
            elif vote == NO:
                no[i] += 1
    return {'voters': voters, 'yes': yes, 'maybe': maybe, 'no': no}


def _unknown():
    return error_response('poll_not_found', 'There is no such poll.', status.HTTP_404_NOT_FOUND)


def _fresh(response):
    # Totals change with every ballot; a cached copy would show an old count.
    response['Cache-Control'] = 'no-store'
    return response


class PollSummaryView(APIView):
    # It reads no user, so it authenticates none: a stale token must not turn
    # the totals into a 401.
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request, slug):
        if slug not in POLLS:
            return _unknown()
        return _fresh(Response(poll_summary(slug)))


class PollBallotView(APIView):
    """Save a student's ballot; the same number again only with replace set.

    The first answer to a number that has voted is 409 ballot_exists, so the
    page can ask the person before their earlier ballot is replaced.
    """

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = 'poll'

    def get_throttles(self):
        # One budget per address: a classroom behind one address shares it.
        return [*super().get_throttles(), ScopedIPRateThrottle()]

    def post(self, request, slug):
        if slug not in POLLS:
            return _unknown()
        serializer = BallotSerializer(data=request.data, context={'shape': POLLS[slug]})
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        fields = {
            'first_name': data['first_name'],
            'last_name': data['last_name'],
            'choices': data['choices'],
        }
        with transaction.atomic():
            row = (
                PollBallot.objects.select_for_update()
                .filter(poll=slug, student_number=data['student_number'])
                .first()
            )
            if row is not None and not data['replace']:
                return _exists()
            if row is not None:
                for name, value in fields.items():
                    setattr(row, name, value)
                row.save()
                replaced = True
            else:
                try:
                    with transaction.atomic():
                        PollBallot.objects.create(poll=slug, student_number=data['student_number'], **fields)
                except IntegrityError:
                    # Another request saved this number between the read and the write.
                    return _exists()
                replaced = False
        return _fresh(Response(
            {'saved': True, 'replaced': replaced, 'summary': poll_summary(slug)},
            status=status.HTTP_200_OK if replaced else status.HTTP_201_CREATED,
        ))


def _exists():
    return error_response(
        'ballot_exists',
        'This student number has already voted. Send the ballot again with replace to change it.',
        status.HTTP_409_CONFLICT,
    )


def ballots_csv(queryset):
    """The owner's export: one row per ballot, one column per candidate."""
    rows = list(queryset.order_by('poll', 'student_number'))
    width = max((len(row.choices) for row in rows), default=0)
    response = HttpResponse(content_type='text/csv; charset=utf-8')
    response['Content-Disposition'] = 'attachment; filename="poll-ballots.csv"'
    # A byte order mark, so a spreadsheet opens Turkish letters as UTF-8.
    response.write('﻿')
    writer = csv.writer(response)
    writer.writerow(
        ['poll', 'student_number', 'first_name', 'last_name', 'created_at', 'updated_at']
        + [f'c{i + 1:02d}' for i in range(width)]
    )
    for row in rows:
        cells = []
        for vote, command in row.choices:
            name = VOTE_NAMES.get(vote, '')
            cells.append(f'{name} C{command + 1}' if command is not None else name)
        writer.writerow(
            [row.poll, row.student_number, row.first_name, row.last_name,
             row.created_at.isoformat(), row.updated_at.isoformat()]
            + cells
        )
    return response
