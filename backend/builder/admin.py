from django.contrib import admin

from .models import PollBallot, Site, SiteSettings
from .polls import ballots_csv


@admin.register(Site)
class SiteAdmin(admin.ModelAdmin):
    list_display = ('title', 'slug', 'owner', 'published', 'updated_at')
    list_filter = ('published',)
    search_fields = ('title', 'slug', 'owner__username')
    prepopulated_fields = {'slug': ('title',)}


@admin.register(SiteSettings)
class SiteSettingsAdmin(admin.ModelAdmin):
    """Editable from Django's own /admin/ too — a superuser fallback to the
    in-app Settings page. Singleton: block adding a second row or deleting it."""

    def has_add_permission(self, request):
        return not SiteSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(PollBallot)
class PollBallotAdmin(admin.ModelAdmin):
    """The only place names and student numbers of a poll can be read."""

    list_display = ('student_number', 'last_name', 'first_name', 'poll', 'updated_at')
    list_filter = ('poll',)
    search_fields = ('student_number', 'first_name', 'last_name')
    readonly_fields = ('created_at', 'updated_at')
    actions = ('export_csv',)

    @admin.action(description='Download the selected ballots as CSV')
    def export_csv(self, request, queryset):
        return ballots_csv(queryset)
