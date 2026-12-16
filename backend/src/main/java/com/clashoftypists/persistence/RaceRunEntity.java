package com.clashoftypists.persistence;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "race_runs")
public class RaceRunEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Long userId;

    private String roomCode;
    private String displayName;
    private String avatarId;
    private int passageId;
    private String passageTitle;
    private String mode;
    private boolean sabotageEnabled;
    private int wpm;
    private double accuracy;
    private long finishTimeMs;

    @Column(columnDefinition = "TEXT")
    private String ghostTimelineJson;

    @Column(columnDefinition = "TEXT")
    private String snapshotText;

    private Instant createdAt = Instant.now();

    public RaceRunEntity() {}

    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }
    public Long getId() { return id; }
    public String getRoomCode() { return roomCode; }
    public void setRoomCode(String roomCode) { this.roomCode = roomCode; }
    public String getDisplayName() { return displayName; }
    public void setDisplayName(String displayName) { this.displayName = displayName; }
    public String getAvatarId() { return avatarId; }
    public void setAvatarId(String avatarId) { this.avatarId = avatarId; }
    public int getPassageId() { return passageId; }
    public void setPassageId(int passageId) { this.passageId = passageId; }
    public String getPassageTitle() { return passageTitle; }
    public void setPassageTitle(String passageTitle) { this.passageTitle = passageTitle; }
    public String getMode() { return mode; }
    public void setMode(String mode) { this.mode = mode; }
    public boolean isSabotageEnabled() { return sabotageEnabled; }
    public void setSabotageEnabled(boolean sabotageEnabled) { this.sabotageEnabled = sabotageEnabled; }
    public int getWpm() { return wpm; }
    public void setWpm(int wpm) { this.wpm = wpm; }
    public double getAccuracy() { return accuracy; }
    public void setAccuracy(double accuracy) { this.accuracy = accuracy; }
    public long getFinishTimeMs() { return finishTimeMs; }
    public void setFinishTimeMs(long finishTimeMs) { this.finishTimeMs = finishTimeMs; }
    public String getGhostTimelineJson() { return ghostTimelineJson; }
    public void setGhostTimelineJson(String ghostTimelineJson) { this.ghostTimelineJson = ghostTimelineJson; }
    public String getSnapshotText() { return snapshotText; }
    public void setSnapshotText(String snapshotText) { this.snapshotText = snapshotText; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
