package com.iceteaaaa.embermusic;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Keeps Ember playing with the screen off or the app in the background, and shows the song with
 * play/pause/next/previous in the notification and on the lock screen.
 */
public class PlaybackService extends Service {
    static final String CHANNEL = "playback";
    static final int ID = 1;
    static PlaybackService instance;
    static Info latest;

    static class Info {
        final String title, artist, art;
        final boolean playing;
        final double position, duration;

        Info(String title, String artist, String art, boolean playing, double position, double duration) {
            this.title = title;
            this.artist = artist;
            this.art = art;
            this.playing = playing;
            this.position = position;
            this.duration = duration;
        }
    }

    private MediaSessionCompat session;
    private PowerManager.WakeLock wake;
    private String artUrl = "";
    private Bitmap artBitmap;

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Now playing", NotificationManager.IMPORTANCE_LOW);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
        session = new MediaSessionCompat(this, "Ember Music");
        session.setCallback(new MediaSessionCompat.Callback() {
            @Override public void onPlay() { send("play", null); }
            @Override public void onPause() { send("pause", null); }
            @Override public void onSkipToNext() { send("next", null); }
            @Override public void onSkipToPrevious() { send("prev", null); }
            @Override public void onSeekTo(long pos) { send("seek", pos / 1000.0); }
        });
        session.setActive(true);
        wake = ((PowerManager) getSystemService(Context.POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ember:playback");
        wake.setReferenceCounted(false);
    }

    private void send(String action, Double position) {
        if (YTBridgePlugin.instance != null) YTBridgePlugin.instance.media(action, position);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (action != null) send(action, null);
        Info info = latest != null ? latest : new Info("Ember Music", "", "", false, 0, 0);
        ServiceCompat.startForeground(this, ID, build(info), Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0);
        update(info);
        return START_NOT_STICKY;
    }

    void update(Info info) {
        session.setMetadata(new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, info.title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, info.artist)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, (long) (info.duration * 1000))
            .putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, info.art.equals(artUrl) ? artBitmap : null)
            .build());
        session.setPlaybackState(new PlaybackStateCompat.Builder()
            .setActions(PlaybackStateCompat.ACTION_PLAY | PlaybackStateCompat.ACTION_PAUSE | PlaybackStateCompat.ACTION_PLAY_PAUSE
                | PlaybackStateCompat.ACTION_SKIP_TO_NEXT | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS | PlaybackStateCompat.ACTION_SEEK_TO)
            .setState(info.playing ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED, (long) (info.position * 1000), info.playing ? 1f : 0f)
            .build());
        if (info.playing) wake.acquire(4 * 60 * 60 * 1000L);
        else if (wake.isHeld()) wake.release();
        getSystemService(NotificationManager.class).notify(ID, build(info));
        if (!info.art.isEmpty() && !info.art.equals(artUrl)) loadArt(info.art);
    }

    private void loadArt(String url) {
        artUrl = url;
        artBitmap = null;
        new Thread(() -> {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(8000);
                try (InputStream in = c.getInputStream()) {
                    Bitmap b = BitmapFactory.decodeStream(in);
                    android.os.Handler h = new android.os.Handler(getMainLooper());
                    h.post(() -> {
                        if (!url.equals(artUrl)) return;
                        artBitmap = b;
                        if (latest != null) update(latest);
                    });
                }
            } catch (Exception ignored) {
                // No cover in the notification; everything else still works.
            }
        }).start();
    }

    private PendingIntent action(String name, int code) {
        Intent i = new Intent(this, PlaybackService.class).setAction(name);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification build(Info info) {
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_ember)
            .setContentTitle(info.title)
            .setContentText(info.artist)
            .setLargeIcon(info.art.equals(artUrl) ? artBitmap : null)
            .setContentIntent(content)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setOngoing(info.playing)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .addAction(android.R.drawable.ic_media_previous, "Previous", action("prev", 1))
            .addAction(info.playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, info.playing ? "Pause" : "Play", action(info.playing ? "pause" : "play", 2))
            .addAction(android.R.drawable.ic_media_next, "Next", action("next", 3))
            .setStyle(new androidx.media.app.NotificationCompat.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2))
            .build();
    }

    @Override
    public void onDestroy() {
        instance = null;
        if (wake.isHeld()) wake.release();
        session.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
