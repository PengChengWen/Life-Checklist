package main

import (
	"strings"
	"testing"
)

func TestPrepare(t *testing.T) {
	w := Wish{ID: 12, UserID: 90, Title: "  旅行 ", Description: "去海边", Public: true, CompleteTime: 100, Priority: 2}
	if !w.prepare(7) || w.ID != 0 || w.UserID != 7 || w.Public || w.Title != "旅行" || w.CompleteTime != 0 || w.CreateTime <= 0 {
		t.Fatalf("invalid private wish: %+v", w)
	}
	w.Status = 1
	if !w.prepare(7) || w.CompleteTime < w.CreateTime {
		t.Fatal("invalid completion date")
	}
	for _, bad := range []Wish{
		{Title: " ", Description: "x"},
		{Title: "a", Description: strings.Repeat("心", 501)},
		{Title: strings.Repeat("心", 51), Description: "x"},
		{Title: "a", Description: "x", Status: 2},
		{Title: "a", Description: "x", Priority: -1},
	} {
		if bad.prepare(7) {
			t.Errorf("accepted invalid wish: %+v", bad)
		}
	}
}
