package com.clashoftypists.api;

import com.clashoftypists.persistence.PassageService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/passages")
@CrossOrigin(origins = "*")
public class PassageController {

    private final PassageService passageService;

    public PassageController(PassageService passageService) {
        this.passageService = passageService;
    }

    @GetMapping
    public List<PassageService.PassageSummary> listPassages(
            @RequestParam(required = false, defaultValue = "ALL") String mode
    ) {
        return passageService.listSummaries(mode);
    }
}